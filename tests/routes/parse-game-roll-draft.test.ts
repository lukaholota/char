import { describe, expect, it } from "vitest";
import { parseGameRollDraft } from "@/server/game-sessions/parse-game-roll-draft";

const now = Date.parse("2026-11-08T10:00:00Z");
const diceless = { d20Mode: null, modeSources: [], groups: [], extra: [], bonus: 0, total: 0, check: null };
const damageRoll = { ...diceless, groups: [{ sides: 6, values: [4] }], total: 4 };
const gaze = { creatureIds: [3], persIds: [], spell: null, effect: { ability: "WIS", damageType: null, isHalfOnSave: false, condition: "frightened" }, dc: 12 };

function buildBody(overrides: Record<string, unknown>) {
  return { idempotencyKey: "0b7c3c1e-1d2f-4a9b-8c3d-5e6f7a8b9c0d", visibility: "PUBLIC", source: "FREE", persId: null, label: "Погляд · Ряткидок", rolledAt: new Date(now).toISOString(), roll: diceless, saves: gaze, ...overrides };
}

describe("parseGameRollDraft: ряткидок цілі без шкоди", () => {
  it("приймає кидок без кубиків, коли ряткидок без шкоди", () => {
    const parsed = parseGameRollDraft(buildBody({}), now);
    expect(parsed).toMatchObject({ draft: { roll: { groups: [], total: 0 }, saves: { effect: { damageType: null, condition: "frightened" }, dc: 12 } } });
  });

  it("ряткидок і шкода без виду — звичайний кидок шкоди: так кидає пастка редактора", () => {
    const parsed = parseGameRollDraft(buildBody({ label: "Пастка · Шкода", roll: damageRoll }), now);
    expect(parsed).toMatchObject({ draft: { roll: { groups: damageRoll.groups, total: 4 }, saves: { effect: { damageType: null, condition: "frightened" } } } });
    expect("draft" in parsed && parsed.draft.roll).not.toHaveProperty("damageType");
  });

  it("шкода без виду проходить ті самі перевірки, що й з видом", () => {
    const d20 = { ...damageRoll, d20Mode: "NORMAL", groups: [{ sides: 20, values: [4] }] };
    expect(parseGameRollDraft(buildBody({ roll: d20 }), now)).toEqual({ problem: "damage cannot be a d20 roll" });
    expect(parseGameRollDraft(buildBody({ roll: { ...damageRoll, total: 5 } }), now)).toEqual({ problem: "total does not match dice" });
  });

  it("кидок без кубиків без такого ряткидка чи з числом — відмова", () => {
    expect(parseGameRollDraft(buildBody({ saves: undefined }), now)).toEqual({ problem: "bad dice groups" });
    expect(parseGameRollDraft(buildBody({ saves: { ...gaze, effect: { ...gaze.effect, damageType: "fire" } } }), now)).toEqual({ problem: "bad dice groups" });
    expect(parseGameRollDraft(buildBody({ roll: { ...diceless, bonus: 3, total: 3 } }), now)).toEqual({ problem: "a save without damage has no dice" });
  });

  it("ряткидок дії статблоку — лише кидок без листа", () => {
    expect(parseGameRollDraft(buildBody({ source: "CHARACTER" }), now)).toMatchObject({ problem: expect.stringMatching(/statblock/) });
  });
});

describe("parseGameRollDraft: кидок зі статблоку своєї істоти", () => {
  it("несе id істоти лише з кидка без листа; без нього — null, кривий id — відмова", () => {
    const attack = { saves: undefined, roll: damageRoll, target: { creatureId: 9, kind: "damage" } };
    expect(parseGameRollDraft(buildBody({ ...attack, fromCreatureId: 4 }), now)).toMatchObject({ draft: { fromCreatureId: 4 } });
    expect(parseGameRollDraft(buildBody(attack), now)).toMatchObject({ draft: { fromCreatureId: null } });
    expect(parseGameRollDraft(buildBody({ ...attack, fromCreatureId: "4" }), now)).toEqual({ problem: "bad roller creature" });
    expect(parseGameRollDraft(buildBody({ ...attack, source: "CHARACTER", persId: 2, fromCreatureId: 4 }), now)).toEqual({ problem: "bad roller creature" });
  });

  it("заклинання з ряткидком зі статблоку приймається, як і з листа", () => {
    const fireball = { creatureIds: [], persIds: [7], spell: { engName: "Fireball", level: 3, ruleset: "RULES_2014" }, dc: 14 };
    const fromStatblock = parseGameRollDraft(buildBody({ roll: damageRoll, saves: fireball, fromCreatureId: 4 }), now);
    expect(fromStatblock).toMatchObject({ draft: { source: "FREE", fromCreatureId: 4, saves: { persIds: [7], spell: { engName: "Fireball" }, effect: { ability: "DEX", damageType: "fire" } } } });
    expect(parseGameRollDraft(buildBody({ roll: damageRoll, saves: fireball, source: "CHARACTER", persId: 2 }), now)).toMatchObject({ draft: { source: "CHARACTER" } });
  });
});

describe("parseGameRollDraft: заклинання без кубиків у 3D-світі", () => {
  const worldCue = { sceneId: 119, from: null, spell: "Shield", volume: null, ruleset: "RULES_2014" };
  const cast = { source: "CHARACTER", persId: 2, label: "Щит", saves: undefined, roll: { ...diceless, worldCue } };

  it("приймає чаклування з листа", () => {
    expect(parseGameRollDraft(buildBody(cast), now)).toMatchObject({ draft: { label: "Щит", roll: { groups: [], total: 0, worldCue } } });
  });

  it.each([
    ["без листа", { ...cast, source: "FREE", persId: null }],
    ["без світу", { ...cast, roll: diceless }],
    ["без заклинання", { ...cast, roll: { ...diceless, worldCue: { ...worldCue, spell: null } } }],
    ["зі зіпсованою сценою", { ...cast, roll: { ...diceless, worldCue: { ...worldCue, sceneId: "119" } } }],
    ["з ціллю", { ...cast, target: { creatureId: 9, kind: "damage" } }],
  ])("%s — відмова", (_, body) => {
    expect(parseGameRollDraft(buildBody(body), now)).toHaveProperty("problem");
  });
});

describe("parseGameRollDraft: обраний варіант закляття", () => {
  const buildCast = (choice: unknown, ruleset = "RULES_2014", spell = "Destructive Wave") =>
    buildBody({ source: "CHARACTER", persId: 2, label: "Закляття", saves: undefined, roll: { ...diceless, worldCue: { sceneId: 119, from: null, spell, volume: null, ruleset, choice } } });

  it("бере варіант із реєстру закляття, чужий — відмова, а не мовчазне відкидання", () => {
    expect(parseGameRollDraft(buildCast("NECROTIC"), now)).toMatchObject({ draft: { roll: { worldCue: { choice: "NECROTIC" } } } });
    for (const choice of ["FIRE", "", null, 7, { key: "NECROTIC" }]) expect(parseGameRollDraft(buildCast(choice), now), String(choice)).toEqual({ problem: "bad spell choice" });
    expect(parseGameRollDraft(buildCast("insanity", "RULES_2014", "Symbol"), now)).toHaveProperty("draft");
    expect(parseGameRollDraft(buildCast("insanity", "RULES_2024", "Symbol"), now)).toEqual({ problem: "bad spell choice" });
  });

  it("у ряткидку цілі варіант міняє вид шкоди, чужий — відмова", () => {
    const buildSaves = (choice?: string) => ({ creatureIds: [3], persIds: [], spell: { engName: "Destructive Wave", level: 5, ruleset: "RULES_2014", ...(choice ? { choice } : {}) }, dc: 15 });
    const twoTypes = { ...damageRoll, groups: [...damageRoll.groups, { sides: 6, values: [3] }], total: 7 };
    const parse = (choice?: string) => parseGameRollDraft(buildBody({ roll: twoTypes, saves: buildSaves(choice) }), now);
    expect(parse()).toMatchObject({ draft: { saves: { effect: { damageType: "thunder", secondDamageType: "radiant" } } } });
    expect(parse("NECROTIC")).toMatchObject({ draft: { saves: { effect: { secondDamageType: "necrotic" } } } });
    expect(parse("FIRE")).toHaveProperty("problem");
  });
});

describe("parseGameRollDraft: номери рядків, яких база не вміщає", () => {
  const largest = 2_147_483_647;
  const fireball = { creatureIds: [3], persIds: [], spell: { engName: "Fireball", level: 3, ruleset: "RULES_2014" }, dc: 14 };
  const withId: Record<string, (id: number) => Record<string, unknown>> = {
    "persId": (id) => ({ source: "CHARACTER", persId: id, saves: undefined, roll: damageRoll }),
    "fromCreatureId": (id) => ({ fromCreatureId: id, saves: undefined, roll: damageRoll }),
    "target.creatureId": (id) => ({ saves: undefined, roll: damageRoll, target: { creatureId: id, kind: "damage" } }),
    "heroTarget.persId": (id) => ({ saves: undefined, roll: damageRoll, heroTarget: { persId: id, kind: "damage" } }),
    "saves.creatureIds": (id) => ({ roll: damageRoll, saves: { ...fireball, creatureIds: [3, id] } }),
    "saves.persIds": (id) => ({ roll: damageRoll, saves: { ...fireball, persIds: [id] } }),
  };

  it.each(Object.keys(withId))("%s: найбільший integer приймає, решту відхиляє до запиту", (field) => {
    expect(parseGameRollDraft(buildBody(withId[field](largest)), now)).toHaveProperty("draft");
    for (const id of [largest + 1, 5e9, 0, -1, 1.5]) expect(parseGameRollDraft(buildBody(withId[field](id)), now)).toHaveProperty("problem");
  });
});
