import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import type { RuleConditionKey } from "@/rules/token-conditions";
import { buildWallVolume, findWall } from "@/rules/world3d/spells/wall-forms";
import type { SpellVolume } from "@/rules/world3d/volumes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { changeHeroConditions } from "@/server/db/game-conditions";
import { cancelGameRoll, confirmRollDamage, insertGameRollEvent } from "@/server/db/game-roll-events";
import { createGameScene } from "@/server/db/game-scenes";
import { bindMemberPers, createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { endUnheldZones, endWorldZone } from "@/server/db/game-world-zone-end";
import { saveCombatState } from "@/server/db/combat-state";
import { applyOwnedOfflineOperation } from "@/server/db/offline-operations";
import { changeConcentration } from "@/server/db/pers-effect-change";
import { createMill, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const HERE: Vec3Mm = [-15_000, 0, 5400];
const WALL: SpellVolume = { ...buildWallVolume(findWall("RULES_2014", "wall-of-fire")!.forms[0], [[-18_000, 0, 8000], [-12_000, 0, 8000]]), side: 1 };
const MEMBERS = "members";
const toldWorld = (mill: Mill) => expect.objectContaining({ worldSceneId: mill.sceneId });

const findSpellId = async (engName: string) => (await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName, ruleset: "RULES_2014" } } })).spellId;
const listEffects = async (persId: number) => (await prisma.persEffect.findMany({ where: { persId }, orderBy: { effectKey: "asc" }, select: { effectKey: true, spell: { select: { engName: true } } } })).map(({ effectKey, spell }) => [effectKey, spell?.engName ?? null]);
const countZones = () => prisma.gameWorldZone.count();
const castWall = (mill: Mill, rollKey: string | null = null) => send(mill, mill.player.id, { kind: "zone-cast", actor: mill.actor, spell: "wall-of-fire", volume: WALL, rollKey });

async function createTable() {
  const mill = await createMill();
  const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
  await prisma.persSpell.create({ data: { persId: persId!, spellId: await findSpellId("Wall of Fire"), learnedAtLevel: 3 } });
  expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [...HERE] })).toMatchObject({ ok: true });
  return { mill, persId: persId! };
}

/// Той самий гравець і той самий лист, але інша кампанія зі своїм 3D-світом.
async function joinSecondCampaign(mill: Mill, persId: number): Promise<Mill> {
  const created = await createGameSession(mill.gm.id, "Друга");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, mill.gm.id))!.inviteToken!, mill.player.id);
  await bindMemberPers(sessionId, mill.player.id, persId);
  const scene = await createGameScene(sessionId, mill.gm.id, "Млин", { kind: "world", template: "mill" });
  if (!scene.ok) throw new Error(scene.error);
  const { id: memberId } = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, persId } });
  const second = { ...mill, sessionId, sceneId: scene.value.id, actor: { kind: "hero" as const, memberId } };
  expect(await send(second, mill.gm.id, { kind: "place", actor: second.actor, goal: [...HERE] })).toMatchObject({ ok: true });
  return second;
}

async function rollWall(mill: Mill, persId: number) {
  const idempotencyKey = randomUUID();
  const roll = {
    d20Mode: null, modeSources: [], groups: [{ sides: 8, values: [3] }], extra: [], bonus: 0, total: 3, check: null,
    worldCue: { sceneId: mill.sceneId, from: `hero:${mill.actor.memberId}`, spell: "Wall of Fire", volume: WALL, ruleset: "RULES_2014" as const },
  };
  const added = await insertGameRollEvent(mill.sessionId, mill.player.id, { idempotencyKey, visibility: "PUBLIC", source: "CHARACTER", persId, label: "Стіна вогню", roll, rolledAt: new Date(), target: null });
  if (!added.ok) throw new Error(added.error);
  return { key: idempotencyKey, seq: added.value.seq };
}

const stun = (mill: Mill, condition: RuleConditionKey) => changeHeroConditions(mill.sessionId, mill.gm.id, mill.actor.memberId, { kind: "toggle", condition, isActive: true });

describe("Зона й концентрація на листі закінчуються разом", () => {
  it("скасований кидок знімає концентрацію й усе, що на ній трималось, а решту ефектів лишає", async () => {
    const { mill, persId } = await createTable();
    const roll = await rollWall(mill, persId);
    expect(await castWall(mill, roll.key)).toMatchObject({ ok: true });
    await prisma.persEffect.createMany({ data: [{ persId, effectKey: "HASTE", endsWithConcentration: true }, { persId, effectKey: "MAGE_ARMOR" }] });
    const room = await hearRoom(mill.sessionId);
    expect(await cancelGameRoll(mill.sessionId, mill.gm.id, roll.seq)).toMatchObject({ ok: true });
    expect([await countZones(), await listEffects(persId)]).toEqual([0, [["MAGE_ARMOR", null]]]);
    await room.expectHeard(expect.arrayContaining([toldWorld(mill), MEMBERS]) as never);
  });

  it("скасований давній кидок не чіпає нового чаклування того самого закляття", async () => {
    const { mill, persId } = await createTable();
    const [first, second] = [await rollWall(mill, persId), await rollWall(mill, persId)];
    expect(await castWall(mill, first.key)).toMatchObject({ ok: true });
    expect(await castWall(mill, second.key)).toMatchObject({ ok: true });
    expect(await cancelGameRoll(mill.sessionId, mill.gm.id, first.seq)).toMatchObject({ ok: true });
    expect([await countZones(), await listEffects(persId)]).toEqual([1, [["CONCENTRATION", "Wall of Fire"]]]);
  });

  it("прибрана зона не зриває концентрації на іншому заклятті, а повтор нічого не змінює", async () => {
    const { mill, persId } = await createTable();
    await castWall(mill);
    const { id: zoneId } = await prisma.gameWorldZone.findFirstOrThrow();
    await prisma.persEffect.updateMany({ where: { persId }, data: { spellId: await findSpellId("Haste") } });
    await prisma.$transaction((tx) => endWorldZone(tx, zoneId));
    expect([await countZones(), await listEffects(persId)]).toEqual([0, [["CONCENTRATION", "Haste"]]]);

    await castWall(mill);
    const { id: nextId } = await prisma.gameWorldZone.findFirstOrThrow();
    await prisma.$transaction((tx) => endWorldZone(tx, nextId));
    await prisma.$transaction((tx) => endWorldZone(tx, nextId));
    expect([await countZones(), await listEffects(persId)]).toEqual([0, []]);
  });

  it("одна концентрація тримає одну стіну: нова в іншій кампанії гасить першу, і та сцена про це чує", async () => {
    const { mill, persId } = await createTable();
    const second = await joinSecondCampaign(mill, persId);
    expect(await castWall(mill)).toMatchObject({ ok: true });
    const room = await hearRoom(mill.sessionId);
    expect(await castWall(second)).toMatchObject({ ok: true });
    await room.expectHeard([toldWorld(mill)]);
    expect([(await look(mill, mill.gm.id)).zones.length, (await look(second, mill.gm.id)).zones.length]).toEqual([0, 1]);
    expect(await listEffects(persId)).toEqual([["CONCENTRATION", "Wall of Fire"]]);
  });

  it("нове чаклування того самого закляття гасить стару зону одразу, ще до нової, і стіл про це чує", async () => {
    const { mill, persId } = await createTable();
    await castWall(mill);
    const room = await hearRoom(mill.sessionId);
    await changeConcentration(persId, await findSpellId("Wall of Fire"), { isNewCast: true });
    expect([await countZones(), await listEffects(persId)]).toEqual([0, [["CONCENTRATION", "Wall of Fire"]]]);
    await room.expectHeard([toldWorld(mill)]);
  });

  it("повернена концентрація живої зони не гасить і стіл не будить, а чаклування з черги гасить стару зону за будь-якого годинника", async () => {
    const { mill, persId } = await createTable();
    const wallOfFire = await findSpellId("Wall of Fire");
    await castWall(mill);
    const room = await hearRoom(mill.sessionId);
    await changeConcentration(persId, wallOfFire);
    expect(await countZones()).toBe(1);
    await room.expectHeard([]);
    const operation = { kind: "concentration", spellId: wallOfFire, isNewCast: true, operationId: randomUUID(), persId, createdAt: "2026-01-01T00:00:00.000Z" } as const;
    expect(await applyOwnedOfflineOperation(mill.player.id, operation)).toMatchObject({ ok: true });
    expect([await countZones(), await listEffects(persId)]).toEqual([0, [["CONCENTRATION", "Wall of Fire"]]]);
    await castWall(mill);
    expect(await applyOwnedOfflineOperation(mill.player.id, operation)).toMatchObject({ ok: true });
    expect(await countZones()).toBe(1);
  });
});

describe("Зміна концентрації на листі", () => {
  it("будить лише кімнату з 3D-світом, і лише коли закляття справді інше", async () => {
    const { mill, persId } = await createTable();
    const haste = await findSpellId("Haste");
    for (const [spellId, wakes] of [[haste, [MEMBERS]], [haste, []], [null, [MEMBERS]], [null, []]] as const) {
      const room = await hearRoom(mill.sessionId);
      await changeConcentration(persId, spellId);
      await room.expectHeard(wakes as never);
    }
    await prisma.gameWorld.deleteMany();
    const flat = await hearRoom(mill.sessionId);
    await changeConcentration(persId, haste);
    await flat.expectHeard([]);
  });
});

describe("Герой упав до 0 ПЗ", () => {
  const hurt = { d20Mode: null, modeSources: [], groups: [], extra: [], bonus: 500, total: 500, check: null };
  const damage = (mill: Mill, persId: number) =>
    insertGameRollEvent(mill.sessionId, mill.gm.id, { idempotencyKey: randomUUID(), visibility: "PUBLIC", source: "FREE", persId: null, label: "Шкода", roll: hurt, rolledAt: new Date(), target: null, heroTarget: { persId, kind: "damage" } } as never);
  const readHp = async (persId: number) => (await prisma.pers.findUniqueOrThrow({ where: { persId } })).currentHp;

  it.each([
    ["кидок із кімнати", async (mill: Mill, persId: number) => {
      const added = await damage(mill, persId);
      if (!added.ok) throw new Error(added.error);
      if ((await readHp(persId)) > 0) expect(await confirmRollDamage(mill.sessionId, mill.gm.id, added.value.seq, [{ amount: 500, defense: null }])).toMatchObject({ ok: true });
    }],
    ["шкода з листа", async (mill: Mill, persId: number) => {
      expect(await applyOwnedOfflineOperation(mill.player.id, { kind: "hp", mode: "damage", amount: 500, operationId: randomUUID(), persId, createdAt: new Date().toISOString() })).toMatchObject({ ok: true });
    }],
    ["стан бою, записаний майстром", async (_mill: Mill, persId: number) => void (await saveCombatState(persId, { currentHp: 0 } as never))],
  ])("%s: зона й концентрація зникають разом, решта ефектів лишається", async (_title, hit) => {
    const { mill, persId } = await createTable();
    await castWall(mill);
    await prisma.persEffect.create({ data: { persId, effectKey: "MAGE_ARMOR" } });
    await hit(mill, persId);
    expect([await readHp(persId), await countZones(), await listEffects(persId)]).toEqual([0, 0, [["MAGE_ARMOR", null]]]);
  });

  it("концентрація без живої зони лишається рішенням гравця", async () => {
    const { mill, persId } = await createTable();
    await changeConcentration(persId, await findSpellId("Haste"));
    await damage(mill, persId);
    await saveCombatState(persId, { currentHp: 0 } as never);
    expect(await listEffects(persId)).toEqual([["CONCENTRATION", "Haste"]]);
  });

  it("зону, яку знайшли мертвою під час читання, прибирають разом із концентрацією, а живу не чіпають", async () => {
    const { mill, persId } = await createTable();
    await castWall(mill);
    expect((await look(mill, mill.gm.id)).zones).toHaveLength(1);
    expect(await listEffects(persId)).toHaveLength(1);
    await prisma.pers.update({ where: { persId }, data: { currentHp: 0 } });
    expect((await look(mill, mill.gm.id)).zones).toEqual([]);
    await vi.waitFor(async () => expect([await countZones(), await listEffects(persId)]).toEqual([0, []]), 5000);

    await prisma.pers.update({ where: { persId }, data: { currentHp: 5 } });
    await castWall(mill);
    await prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions: ["stunned"] } });
    expect((await look(mill, mill.gm.id)).zones).toEqual([]);
    await vi.waitFor(async () => expect([await countZones(), await listEffects(persId)]).toEqual([0, []]), 5000);
  });

  it("герой, який уже підвівся, зону не втрачає через запізнілий запит", async () => {
    const { mill, persId } = await createTable();
    await castWall(mill);
    const { id } = await prisma.gameWorldZone.findFirstOrThrow();
    await endUnheldZones(prisma, [id]);
    expect([await countZones(), await listEffects(persId)]).toEqual([1, [["CONCENTRATION", "Wall of Fire"]]]);
  });
});

describe("Стан, що позбавляє дій", () => {
  it("завершує зону разом із концентрацією, і стіл чує обидва", async () => {
    const { mill, persId } = await createTable();
    await castWall(mill);
    const room = await hearRoom(mill.sessionId);
    expect(await stun(mill, "stunned")).toEqual({ ok: true, value: null });
    expect([await countZones(), await listEffects(persId)]).toEqual([0, []]);
    await room.expectHeard(expect.arrayContaining([toldWorld(mill), MEMBERS, "session"]) as never);
  });

  it("з проваленого ряткидка діє так само", async () => {
    const { mill, persId } = await createTable();
    await castWall(mill);
    const roll = { d20Mode: null, modeSources: [], groups: [], extra: [], bonus: 0, total: 0, check: null };
    const saves = { creatureIds: [], persIds: [persId], dc: 99, effect: { ability: "WIS" as const, damageType: null, isHalfOnSave: false, condition: "paralyzed" as const } };
    expect(await insertGameRollEvent(mill.sessionId, mill.player.id, { idempotencyKey: randomUUID(), visibility: "PUBLIC", source: "CHARACTER", persId, label: "Утримання особи", roll, rolledAt: new Date(), target: null, saves } as never)).toMatchObject({ ok: true });
    expect([await countZones(), await listEffects(persId)]).toEqual([0, []]);
  });

  it("інший стан, а також концентрація без зони лишаються, як були", async () => {
    const { mill, persId } = await createTable();
    await castWall(mill);
    await stun(mill, "poisoned");
    expect([await countZones(), await listEffects(persId)]).toEqual([1, [["CONCENTRATION", "Wall of Fire"]]]);
    await changeConcentration(persId, await findSpellId("Haste"));
    await stun(mill, "stunned");
    expect(await listEffects(persId)).toEqual([["CONCENTRATION", "Haste"]]);
  });
});
