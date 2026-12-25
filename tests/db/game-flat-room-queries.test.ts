import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase, resetUserData } from "../user-data";
import { createPers, createUser } from "./game-world-setup";
import { listQueries } from "./query-log";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { endCombat, startCombat } from "@/server/db/game-combat";
import { changeHeroConditions } from "@/server/db/game-conditions";
import { cancelGameRoll, insertGameRollEvent } from "@/server/db/game-roll-events";
import { bindMemberPers, createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { changeConcentration, endPersEffectsAfterRest } from "@/server/db/pers-effect-change";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(resetUserData);
afterAll(disconnectDatabase);

async function createFlatRoom() {
  const [gm, player] = await Promise.all([createUser("gm"), createUser("player")]);
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, player.id);
  const persId = await createPers(player.id, "Арвен");
  await bindMemberPers(sessionId, player.id, persId);
  return { gm, player, sessionId, persId };
}

const findSpellId = async (engName: string) => (await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName, ruleset: "RULES_2014" } } })).spellId;
const readConcentration = async (persId: number) => (await prisma.persEffect.findMany({ where: { persId, effectKey: "CONCENTRATION" } })).map(({ spellId }) => spellId);

/// Кімнати без 3D-сцени за тривалі зони не платять: число запитів тут зафіксовано до появи зон.
describe("Пласка кімната: скільки запитів коштує чинна дія", () => {
  it("скасування кидка позначає подію, дописує запис і коштує стільки ж", async () => {
    const { gm, player, sessionId, persId } = await createFlatRoom();
    const roll = { d20Mode: "NORMAL" as const, modeSources: [], groups: [{ sides: 20, values: [12] }], extra: [], bonus: 0, total: 12, check: null };
    const added = await insertGameRollEvent(sessionId, player.id, { idempotencyKey: randomUUID(), visibility: "PUBLIC", source: "CHARACTER", persId, label: "Кидок", roll, rolledAt: new Date(), target: null });
    if (!added.ok) throw new Error(added.error);
    const queries = await listQueries(async () => expect(await cancelGameRoll(sessionId, gm.id, added.value.seq)).toMatchObject({ ok: true, value: [{ isCancelled: true }, { cancelsSeq: added.value.seq }] }));
    expect(queries).toHaveLength(24);
    expect(await cancelGameRoll(sessionId, gm.id, added.value.seq)).toMatchObject({ ok: false });
  });

  it("зміна концентрації лишає одну нову, знімає залежне й коштує чотири запити замість шести", async () => {
    const { persId } = await createFlatRoom();
    const [haste, bless] = await Promise.all([findSpellId("Haste"), findSpellId("Bless")]);
    await changeConcentration(persId, haste);
    await prisma.persEffect.create({ data: { persId, effectKey: "HASTE", spellId: haste, endsWithConcentration: true } });
    const queries = await listQueries(async () => expect(await changeConcentration(persId, bless)).toEqual({ success: true }));
    expect(queries).toHaveLength(4);
    expect(await prisma.persEffect.findMany({ where: { persId }, select: { effectKey: true, spellId: true } })).toEqual([{ effectKey: "CONCENTRATION", spellId: bless }]);
    await changeConcentration(persId, null);
    expect(await readConcentration(persId)).toEqual([]);
  });

  it("два заклинання поспіль не сваряться за концентрацію: лишається одна", async () => {
    const { persId } = await createFlatRoom();
    const spells = await Promise.all([findSpellId("Haste"), findSpellId("Bless")]);
    const results = await Promise.all([...spells, ...spells, ...spells].map((spellId) => changeConcentration(persId, spellId)));
    expect(results.every(({ success }) => success)).toBe(true);
    expect(await prisma.persEffect.count({ where: { persId } })).toBe(1);
  });

  it("короткий відпочинок лишає Обладунок мага, довгий знімає все й один рівень виснаження", async () => {
    const { persId } = await createFlatRoom();
    await changeConcentration(persId, await findSpellId("Haste"));
    await prisma.persEffect.create({ data: { persId, effectKey: "MAGE_ARMOR" } });
    await prisma.pers.update({ where: { persId }, data: { exhaustionLevel: 2 } });
    const short = await listQueries(() => endPersEffectsAfterRest(persId, "SHORT"));
    expect(await prisma.persEffect.findMany({ where: { persId }, select: { effectKey: true } })).toEqual([{ effectKey: "MAGE_ARMOR" }]);
    const long = await listQueries(() => endPersEffectsAfterRest(persId, "LONG"));
    expect(await prisma.persEffect.count({ where: { persId } })).toBe(0);
    expect((await prisma.pers.findUniqueOrThrow({ where: { persId } })).exhaustionLevel).toBe(1);
    expect([short.length, long.length]).toEqual([1, 2]);
  });

  it("скасований кидок лишає концентрацію на листі", async () => {
    const { gm, player, sessionId, persId } = await createFlatRoom();
    const haste = await findSpellId("Haste");
    await changeConcentration(persId, haste);
    const roll = { d20Mode: null, modeSources: [], groups: [{ sides: 8, values: [3] }], extra: [], bonus: 0, total: 3, check: null };
    const added = await insertGameRollEvent(sessionId, player.id, { idempotencyKey: randomUUID(), visibility: "PUBLIC", source: "CHARACTER", persId, label: "Кидок", roll, rolledAt: new Date(), target: null });
    if (!added.ok) throw new Error(added.error);
    expect(await cancelGameRoll(sessionId, gm.id, added.value.seq)).toMatchObject({ ok: true });
    expect(await readConcentration(persId)).toEqual([haste]);
  });

  it.each(["stunned", "poisoned"] as const)("стан «%s» лишає концентрацію на листі й коштує стільки ж", async (condition) => {
    const { gm, sessionId, persId } = await createFlatRoom();
    const haste = await findSpellId("Haste");
    await changeConcentration(persId, haste);
    const { id: heroId } = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, persId } });
    const queries = await listQueries(async () => expect(await changeHeroConditions(sessionId, gm.id, heroId, { kind: "toggle", condition, isActive: true })).toEqual({ ok: true, value: null }));
    expect(queries).toHaveLength(5);
    expect((await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: heroId } })).conditions).toEqual([condition]);
    expect(await readConcentration(persId)).toEqual([haste]);
  });

  it("провалений ряткидок зі станом лишає концентрацію на листі", async () => {
    const { player, sessionId, persId } = await createFlatRoom();
    const haste = await findSpellId("Haste");
    await changeConcentration(persId, haste);
    const roll = { d20Mode: null, modeSources: [], groups: [], extra: [], bonus: 0, total: 0, check: null };
    const saves = { creatureIds: [], persIds: [persId], dc: 99, effect: { ability: "WIS" as const, damageType: null, isHalfOnSave: false, condition: "paralyzed" as const } };
    expect(await insertGameRollEvent(sessionId, player.id, { idempotencyKey: randomUUID(), visibility: "PUBLIC", source: "CHARACTER", persId, label: "Утримання особи", roll, rolledAt: new Date(), target: null, saves } as never)).toMatchObject({ ok: true });
    expect((await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, persId } })).conditions).toEqual(["paralyzed"]);
    expect(await readConcentration(persId)).toEqual([haste]);
  });

  it("кінець бою прибирає учасників бою й коштує стільки ж", async () => {
    const { gm, sessionId, persId } = await createFlatRoom();
    const haste = await findSpellId("Haste");
    await changeConcentration(persId, haste);
    expect(await startCombat(sessionId, gm.id)).toMatchObject({ ok: true });
    const queries = await listQueries(async () => expect(await endCombat(sessionId, gm.id)).toEqual({ ok: true, value: { rounds: 1 } }));
    expect(queries).toHaveLength(8);
    expect(await readConcentration(persId)).toEqual([haste]);
    expect(await prisma.gameCombatant.count({ where: { gameSessionId: sessionId } })).toBe(0);
    expect(await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId }, select: { combatRound: true, combatSceneId: true, combatCurrentCombatantId: true } })).toEqual({ combatRound: null, combatSceneId: null, combatCurrentCombatantId: null });
  });
});
