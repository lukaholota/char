import { describe, expect, it } from "vitest";
import type { GameRoll } from "@/rules/game-roll";
import { splitSaveDamage } from "@/rules/game-roll-saves";
import { parseGameRollDraft } from "./parse-game-roll-draft";

const NOW = Date.parse("2026-11-02T15:17:00Z");
const draftBody = (clientTimes: { rolledAt: string; sentAt?: string }) => ({
  idempotencyKey: "0b8f2c4e-1d2a-4f3b-9c8d-7e6f5a4b3c2d",
  visibility: "PUBLIC",
  source: "FREE",
  persId: null,
  label: "1к20",
  roll: { groups: [{ sides: 20, values: [12] }], d20Mode: null, modeSources: [], extra: [], bonus: 0, total: 12, check: null },
  ...clientTimes,
});
const rolledAtOf = (result: ReturnType<typeof parseGameRollDraft>) => ("draft" in result ? result.draft.rolledAt.getTime() : null);

describe("час кидка", () => {
  it("годинник гравця, що відстає, не робить живий кидок «надісланим пізніше»", () => {
    const slowClock = NOW - 60_000;
    const body = draftBody({ rolledAt: new Date(slowClock - 200).toISOString(), sentAt: new Date(slowClock).toISOString() });
    expect(rolledAtOf(parseGameRollDraft(body, NOW))).toBe(NOW - 200);
  });

  it("кидок із черги лишається пізнім на стільки, скільки чекав у гравця", () => {
    const body = draftBody({ rolledAt: new Date(NOW - 5 * 60_000).toISOString(), sentAt: new Date(NOW).toISOString() });
    expect(rolledAtOf(parseGameRollDraft(body, NOW))).toBe(NOW - 5 * 60_000);
  });

  it("без часу надсилання бере час гравця, але не з майбутнього", () => {
    expect(rolledAtOf(parseGameRollDraft(draftBody({ rolledAt: new Date(NOW + 60_000).toISOString() }), NOW))).toBe(NOW);
  });
});

describe("ряткидки цілей", () => {
  const damage = { groups: [{ sides: 6, values: [4, 5] }], d20Mode: null, modeSources: [], extra: [], bonus: 0, total: 9, check: null };
  const saves = { creatureIds: [3, 4], spell: { engName: "Fireball", level: 3, ruleset: "RULES_2014" }, dc: 15 };
  const sheetBody = (extra: Record<string, unknown>) => ({ ...draftBody({ rolledAt: new Date(NOW).toISOString() }), source: "CHARACTER", persId: 5, label: "Вогняна куля · Шкода", roll: damage, ...extra });

  it("кладе ряткидки зони в кидок шкоди з листа", () => {
    const result = parseGameRollDraft(sheetBody({ saves }), NOW);
    expect("draft" in result && result.draft.saves).toMatchObject({ ...saves, persIds: [] });
  });

  it("шкода двох типів приходить двома групами кубиків — інакше не видно, де який тип", () => {
    const iceStorm = { ...saves, spell: { engName: "Ice Storm", level: 4, ruleset: "RULES_2014" } };
    const twoGroups = { ...damage, groups: [{ sides: 8, values: [5, 4] }, { sides: 6, values: [6, 3, 2, 4] }], total: 24 };
    const result = parseGameRollDraft(sheetBody({ saves: iceStorm, roll: twoGroups }), NOW);
    expect("draft" in result && result.draft.saves?.effect).toMatchObject({ damageType: "bludgeoning", secondDamageType: "cold" });
    expect(parseGameRollDraft(sheetBody({ saves: iceStorm }), NOW)).toEqual({ problem: "damage of two types needs two dice groups" });
  });

  it("÷2 на шкоді двох типів лишається в збереженому кидку, інакше частини типів не сходяться з підсумком", () => {
    const iceStorm = { ...saves, spell: { engName: "Ice Storm", level: 4, ruleset: "RULES_2014" } };
    const halved: GameRoll = { ...damage, groups: [{ sides: 8, values: [5, 4] }, { sides: 6, values: [6, 3, 2, 5] }], damageMultiplier: 0.5, total: 12 };
    const result = parseGameRollDraft(sheetBody({ saves: iceStorm, roll: halved }), NOW);
    if (!("draft" in result) || !result.draft.saves) throw new Error("draft expected");
    expect(splitSaveDamage(result.draft.roll, result.draft.saves.effect)).toEqual(splitSaveDamage(halved, result.draft.saves.effect));
  });

  it("порожні цілі приймає лише від площі у світі", () => {
    const empty = { ...saves, creatureIds: [] };
    const worldCue = { sceneId: 5, from: "hero:7", spell: "Fireball", volume: { shape: "sphere", origin: [0, 0, 0], sizeFeet: 20 }, ruleset: "RULES_2014" };
    expect(parseGameRollDraft(sheetBody({ saves: empty, roll: { ...damage, worldCue } }), NOW)).toMatchObject({ draft: { saves: { creatureIds: [], persIds: [] } } });
    for (const roll of [damage, { ...damage, worldCue: { ...worldCue, volume: null } }, { ...damage, worldCue: "sphere" }, null]) {
      expect("problem" in parseGameRollDraft(sheetBody({ saves: empty, roll }), NOW)).toBe(true);
    }
  });

  it("відмовляє ряткидкам разом з ціллю, з к20 чи з зіпсованим записом; заклинання зі статблоку — як із листа", () => {
    expect(parseGameRollDraft(sheetBody({ saves, target: { creatureId: 3, kind: "damage" } }), NOW)).toEqual({ problem: "a roll has one kind of target" });
    expect(parseGameRollDraft(sheetBody({ saves, source: "FREE", persId: null }), NOW)).toMatchObject({ draft: { source: "FREE", saves: { spell: saves.spell } } });
    expect(parseGameRollDraft(sheetBody({ saves: { ...saves, dc: "15" } }), NOW)).toEqual({ problem: "bad saves" });
    const d20 = { ...damage, groups: [{ sides: 20, values: [12] }], d20Mode: "NORMAL", total: 12 };
    expect("problem" in parseGameRollDraft(sheetBody({ saves, roll: d20 }), NOW)).toBe(true);
  });
});

describe("ціль-герой кидка зі статблоку", () => {
  const damage = { groups: [{ sides: 6, values: [4, 5] }], d20Mode: null, modeSources: [], extra: [], bonus: 0, total: 9, check: null };
  const creatureBody = (extra: Record<string, unknown>) => ({ ...draftBody({ rolledAt: new Date(NOW).toISOString() }), source: "FREE", persId: null, label: "Гоблін · Шкода", roll: damage, ...extra });

  it("кладе героя в кидок шкоди зі статблоку", () => {
    const result = parseGameRollDraft(creatureBody({ heroTarget: { persId: 5, kind: "damage" } }), NOW);
    expect("draft" in result && result.draft.heroTarget).toEqual({ persId: 5, kind: "damage" });
  });

  it("«Зцілення» без кубиків лікує героя числом", () => {
    const heal = { ...damage, groups: [], bonus: 70, total: 70 };
    const result = parseGameRollDraft(creatureBody({ source: "CHARACTER", persId: 4, label: "Зцілення · Лікування", roll: heal, heroTarget: { persId: 5, kind: "heal" } }), NOW);
    expect("draft" in result && result.draft).toMatchObject({ heroTarget: { persId: 5, kind: "heal" }, roll: { groups: [], total: 70 } });
  });

  it("приймає героя з листа (вогонь по своїх), відмовляє зіпсованому запису й шкоді на к20", () => {
    expect("draft" in parseGameRollDraft(creatureBody({ source: "CHARACTER", persId: 4, heroTarget: { persId: 5, kind: "damage" } }), NOW)).toBe(true);
    expect(parseGameRollDraft(creatureBody({ heroTarget: { persId: "5", kind: "damage" } }), NOW)).toEqual({ problem: "bad hero target" });
    const d20 = { ...damage, groups: [{ sides: 20, values: [12] }], d20Mode: "NORMAL", total: 12 };
    expect(parseGameRollDraft(creatureBody({ roll: d20, heroTarget: { persId: 5, kind: "damage" } }), NOW)).toEqual({ problem: "damage cannot be a d20 roll" });
    expect("draft" in parseGameRollDraft(creatureBody({ roll: d20, heroTarget: { persId: 5, kind: "attack" } }), NOW)).toBe(true);
  });
});

describe("типи шкоди", () => {
  it("кидок зберігає тип зброї, додаткових кубиків і пласких бонусів — без них журнал не ділить шкоду, а опори не працюють", () => {
    const roll = {
      groups: [{ sides: 6, values: [5] }], d20Mode: null, modeSources: [], bonus: 12, total: 20, check: null,
      damageType: "SLASHING",
      extra: [{ sides: 4, sign: 1, label: "Меч · Дробяча", value: 3, damageType: "BLUDGEONING" }],
      bonusParts: [{ label: "Меч · Дробяча", value: 2, damageType: "BLUDGEONING" }],
    };
    const result = parseGameRollDraft({ ...draftBody({ rolledAt: new Date(NOW).toISOString() }), label: "Меч · Шкода", roll }, NOW);
    expect("draft" in result && result.draft.roll).toMatchObject({ damageType: "SLASHING", extra: [{ damageType: "BLUDGEONING" }], bonusParts: [{ value: 2, damageType: "BLUDGEONING" }] });
  });
});

describe("кидок ініціативи", () => {
  const initiativeOf = (body: Record<string, unknown>) => {
    const result = parseGameRollDraft({ ...draftBody({ rolledAt: new Date(NOW).toISOString() }), ...body }, NOW);
    return "draft" in result ? result.draft.isInitiative : "rejected";
  };

  it("стає в чергу бою лише з листа персонажа", () => {
    expect(initiativeOf({ source: "CHARACTER", persId: 7, isInitiative: true })).toBe(true);
    expect(initiativeOf({ source: "FREE", isInitiative: true })).toBe(false);
    expect(initiativeOf({ source: "CHARACTER", persId: 7, isInitiative: "yes" })).toBe(false);
    expect(initiativeOf({ source: "CHARACTER", persId: 7 })).toBe(false);
  });
});

describe("настрій кидка", () => {
  const withMood = (mood: unknown) => parseGameRollDraft({ ...draftBody({ rolledAt: new Date(NOW).toISOString() }), roll: { ...draftBody({ rolledAt: "" }).roll, mood } }, NOW);

  it("зберігає емодзі, яке бачать усі, і відмовляє чужому значенню", () => {
    expect(withMood("PRAYING")).toMatchObject({ draft: { roll: { mood: "PRAYING" } } });
    const plain = withMood(undefined);
    expect("draft" in plain && "mood" in plain.draft.roll).toBe(false);
    expect(withMood("<script>")).toEqual({ problem: "bad mood" });
  });
});

describe("місце дії у 3D-світі", () => {
  const withCue = (worldCue: unknown) => {
    const body = draftBody({ rolledAt: new Date(NOW).toISOString() });
    const result = parseGameRollDraft({ ...body, roll: { ...body.roll, worldCue } }, NOW);
    return "draft" in result ? result.draft.roll : null;
  };
  const cue = { sceneId: 119, from: "hero:7", spell: "Fireball", volume: { shape: "sphere", origin: [0, 4572, 0], sizeFeet: 20 } };

  it("лишає справне, а зіпсоване відкидає без шкоди для кидка", () => {
    expect(withCue({ ...cue, note: "<script>" })?.worldCue).toEqual(cue);
    expect(withCue({ ...cue, volume: null })?.worldCue).toEqual({ ...cue, volume: null });
    const spoiled = withCue({ ...cue, sceneId: "119" });
    expect(spoiled).toMatchObject({ total: 12 });
    expect(spoiled).not.toHaveProperty("worldCue");
  });
});

describe("чари без кидка з ціллю", () => {
  const roll = { groups: [], d20Mode: null, modeSources: [], extra: [], bonus: 0, total: 0, check: null, worldCue: { sceneId: 5, from: null, spell: "Hold Person", volume: null } };
  const castBody = (extra: Record<string, unknown>) => ({ ...draftBody({ rolledAt: new Date(NOW).toISOString() }), source: "CHARACTER", persId: 5, label: "Hold Person", roll, ...extra });
  const castTargets = { creatureIds: [3], persIds: [] };

  it("бере ціль від героя й від істоти зі статблоку, а без неї поля не додає", () => {
    expect(parseGameRollDraft(castBody({ castTargets }), NOW)).toMatchObject({ draft: { castTargets } });
    expect(parseGameRollDraft(castBody({ source: "FREE", persId: null, fromCreatureId: 9, castTargets }), NOW)).toMatchObject({ draft: { fromCreatureId: 9, castTargets } });
    const plain = parseGameRollDraft(castBody({}), NOW);
    expect("draft" in plain && "castTargets" in plain.draft).toBe(false);
  });

  it("відмовляє цілі в кидку з кубиками, завеликому чи зіпсованому списку й чарам без того, хто чаклує", () => {
    const dice = { ...roll, groups: [{ sides: 6, values: [3] }], total: 3 };
    for (const extra of [{ roll: dice, castTargets }, { castTargets: { creatureIds: Array.from({ length: 13 }, (_, index) => index + 1), persIds: [] } }, { castTargets: { creatureIds: [2 ** 40], persIds: [] } }, { castTargets: { creatureIds: ["3"], persIds: [] } }, { castTargets: null }]) {
      expect(parseGameRollDraft(castBody(extra), NOW)).toEqual({ problem: "bad cast target" });
    }
    expect("problem" in parseGameRollDraft(castBody({ source: "FREE", persId: null }), NOW)).toBe(true);
  });
});
