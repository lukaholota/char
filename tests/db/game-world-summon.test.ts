import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { MAP_CREATURE_LIMITS } from "@/rules/game-map-creatures";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldReply } from "@/rules/world3d/protocol";
import type { Vec3Mm } from "@/rules/world3d/units";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { startCombat } from "@/server/db/game-combat";
import { addGoblin, addMasterHero, createMill, createUser, GALLERY, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { createTable, FAR, HERE, putNodes } from "./game-world-table";

vi.setConfig({ testTimeout: 90_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const YARD: Vec3Mm = [-17_000, 0, 5400];
const HALL: Vec3Mm = [-8000, 0, -5000];
const UNDER_GALLERY: Vec3Mm = [-7500, 0, -1500];
const WRONG_PAIR = { ok: false, reason: "invalid", message: "Це закляття такої істоти не кличе" };
const NO_ROOM = { ok: false, reason: "blocked", message: "Тут істота не поміститься" };

const summon = (mill: Mill, creatureKey: string, change: { userId?: number; spell?: string; goal?: Vec3Mm; commandId?: string } = {}) =>
  send(mill, change.userId ?? mill.player.id, { kind: "summon", actor: mill.actor, spellEngName: change.spell ?? "Find Familiar", creatureKey, goal: [...(change.goal ?? YARD)] }, change.commandId);
const listCreatures = (sceneId: number) => prisma.gameMapCreature.findMany({ where: { gameSceneId: sceneId }, orderBy: { id: "asc" }, include: { worldActors: true } });
const findPlaces = async ({ sceneId }: Mill) => (await listCreatures(sceneId)).map(({ creatureKey, worldActors }) => [creatureKey, worldActors.map(({ xMm, yMm, zMm }) => [xMm, yMm, zMm])]);

async function openYard(at: Vec3Mm = HERE) {
  const mill = await createMill();
  expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [...at] })).toMatchObject({ ok: true });
  return mill;
}
const setRuleset = (mill: Mill, ruleset: "RULES_2024") => prisma.pers.updateMany({ where: { userId: mill.player.id }, data: { ruleset } });

async function setTurn(mill: Mill, isHeroTurn: boolean) {
  const current = (await prisma.gameCombatant.findMany({ where: { gameSessionId: mill.sessionId } })).find((row) => (row.persId !== null) === isHeroTurn)!;
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: current.id } });
}

async function expectNothingAdded(mill: Mill, reply: WorldReply, expected: object) {
  expect(reply).toMatchObject(expected);
  expect(await prisma.gameMapCreature.count({ where: { gameSceneId: mill.sceneId } })).toBe(0);
}

describe("прикликання у світі", () => {
  it("істота стає на вибране місце з господарем, повними хітами й номером; ходить нею він", async () => {
    const mill = await openYard();
    const { expectHeard } = await hearRoom(mill.sessionId);
    expect(await summon(mill, "owl")).toMatchObject({ ok: true, message: "Сова" });
    await expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: false, ownerUserIds: [] }, "session"]);

    const [owl] = await listCreatures(mill.sceneId);
    expect(owl).toMatchObject({ creatureKey: "owl", ruleset: "RULES_2014", number: 1, controllerMemberId: mill.actor.memberId, worldActors: [{ xMm: YARD[0], zMm: YARD[2] }] });
    expect(owl.hpCurrent).toBe(owl.hpMax);
    expect((await look(mill, mill.player.id)).actors.find(({ key }) => key === `creature:${owl.id}`)).toMatchObject({ canMove: true, isFoe: false, size: "TINY" });
  });

  it("та сама команда двічі, навіть водночас, дає одну істоту", async () => {
    const mill = await openYard();
    const commandId = randomUUID();
    const replies = await Promise.all([summon(mill, "owl", { commandId }), summon(mill, "owl", { commandId })]);
    expect(replies).toMatchObject([{ ok: true, message: "Сова" }, { ok: true, message: "Сова" }]);
    expect(await summon(mill, "owl", { commandId })).toMatchObject({ ok: true, message: "Сова" });
    expect(await findPlaces(mill)).toHaveLength(1);
  });

  it("у вузькому місці стає середня, а не велика; зайняте місце й далеке відмовляють своїм текстом", async () => {
    const mill = await openYard();
    const side = (id: string, x: number): WorldNode => ({ id, kind: "slab", at: [x, 1000, YARD[2]], yaw: 0, size: [300, 1000, 1600], material: "planks", holes: [] });
    await putNodes(mill, [side("lane-west", YARD[0] - 700), side("lane-east", YARD[0] + 700)]);
    const steed = { spell: "Find Steed" };
    await expectNothingAdded(mill, await summon(mill, "warhorse", steed), NO_ROOM);
    await expectNothingAdded(mill, await summon(mill, "owl", { goal: HERE }), NO_ROOM);
    await expectNothingAdded(mill, await summon(mill, "owl", { goal: FAR }), { ok: false, reason: "out_of_range", message: "Задалеко: дальність 10 фт" });
    expect(await summon(mill, "mastiff", steed)).toMatchObject({ ok: true });
    expect(await findPlaces(mill)).toEqual([["mastiff", [[YARD[0], expect.any(Number), YARD[2]]]]]);
  });

  it("з галереї кличе на підлогу зали, а під саму галерею — ні", async () => {
    const mill = await openYard(GALLERY);
    await expectNothingAdded(mill, await summon(mill, "warhorse", { spell: "Find Steed", goal: UNDER_GALLERY }), { ok: false, reason: "blocked", message: "Між заклиначем і цим місцем суцільна перешкода" });
    expect(await summon(mill, "warhorse", { spell: "Find Steed", goal: HALL })).toMatchObject({ ok: true });
    expect(await findPlaces(mill)).toEqual([["warhorse", [HALL]]]);
  });

  it("чужим героєм і зі сторони не кличуть; майстер — може", async () => {
    const { mill, arwen, borin } = await createTable();
    const stranger = await createUser("stranger");
    const observer = await createUser("observer");
    await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: observer.id, role: "PLAYER" } });
    for (const userId of [borin.userId, stranger.id, observer.id]) await expectNothingAdded(mill, await summon(mill, "owl", { userId }), { ok: false, reason: "forbidden" });
    expect(await summon(mill, "owl", { userId: mill.gm.id })).toMatchObject({ ok: true });
    expect(await listCreatures(mill.sceneId)).toMatchObject([{ controllerMemberId: arwen.memberId }]);
  });

  it("майстер кличе за власного героя: істота належить тому героєві, редакція його ж, а гравець за нього не кличе", async () => {
    const mill = await openYard();
    const own = await addMasterHero(mill, "Мірель");
    await prisma.pers.update({ where: { persId: own.persId }, data: { ruleset: "RULES_2024" } });
    expect(await send(mill, mill.gm.id, { kind: "place", actor: own.actor, goal: [...FAR] })).toMatchObject({ ok: true });
    const goal: Vec3Mm = [FAR[0] + 3000, FAR[1], FAR[2]];
    const asOwn = (userId: number) => summon({ ...mill, actor: own.actor }, "otherworldly-steed", { userId, spell: "Find Steed", goal });
    await expectNothingAdded(mill, await asOwn(mill.player.id), { ok: false, reason: "forbidden" });
    expect(await asOwn(mill.gm.id)).toMatchObject({ ok: true });
    expect(await listCreatures(mill.sceneId)).toMatchObject([{ creatureKey: "otherworldly-steed", ruleset: "RULES_2024", controllerMemberId: own.memberId }]);
  });

  it("команда не ставить будь-кого з бестіарію: пару «закляття — істота» звіряє редакція героя", async () => {
    const mill = await openYard();
    for (const [spell, key] of [["Find Familiar", "goblin"], ["Find Familiar", "warhorse"], ["Fireball", "owl"], ["constructor", "owl"], ["Find Steed", "otherworldly-steed"]]) await expectNothingAdded(mill, await summon(mill, key, { spell }), WRONG_PAIR);
    await setRuleset(mill, "RULES_2024");
    await expectNothingAdded(mill, await summon(mill, "warhorse", { spell: "Find Steed" }), WRONG_PAIR);
    expect(await summon(mill, "otherworldly-steed", { spell: "Find Steed" })).toMatchObject({ ok: true });
    expect(await listCreatures(mill.sceneId)).toMatchObject([{ creatureKey: "otherworldly-steed", ruleset: "RULES_2024" }]);
  });

  it("не свій хід і герой без тями — відмова; у свій хід істота в чергу сама не стає", async () => {
    const mill = await openYard();
    await prisma.pers.updateMany({ where: { userId: mill.player.id }, data: { currentHp: 0 } });
    await expectNothingAdded(mill, await summon(mill, "owl"), { ok: false, reason: "blocked", message: "Арвен зараз не може діяти" });
    await prisma.pers.updateMany({ where: { userId: mill.player.id }, data: { currentHp: 5 } });
    await addGoblin(mill, FAR);
    expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    await setTurn(mill, false);
    expect(await summon(mill, "owl")).toMatchObject({ ok: false, reason: "out_of_turn" });
    await setTurn(mill, true);
    const before = await prisma.gameCombatant.count();
    expect(await summon(mill, "owl")).toMatchObject({ ok: true });
    expect(await prisma.gameCombatant.count()).toBe(before);
  });

  it("повна сцена: зрозумілий текст і жодного сліду, а звільнилося місце — та сама команда проходить", async () => {
    const mill = await openYard();
    await prisma.gameMapCreature.createMany({ data: Array.from({ length: MAP_CREATURE_LIMITS.perScene }, (_, index) => ({ gameSessionId: mill.sessionId, gameSceneId: mill.sceneId, creatureKey: "goblin", ruleset: "RULES_2014" as const, number: index + 1 })) });
    const commandId = randomUUID();
    expect(await summon(mill, "owl", { commandId })).toEqual({ ok: false, reason: "occupied", message: "На сцені вже 100 істот — попросіть майстра прибрати зайвих" });
    expect(await listCreatures(mill.sceneId)).toHaveLength(MAP_CREATURE_LIMITS.perScene);
    expect(await prisma.gameWorldReceipt.count({ where: { commandId } })).toBe(0);
    await prisma.gameMapCreature.deleteMany({ where: { gameSceneId: mill.sceneId, number: 7 } });
    expect(await summon(mill, "owl", { commandId })).toMatchObject({ ok: true });
  });

  it("прихований ворог на цьому місці себе не видає: істота стає поруч", async () => {
    const mill = await openYard();
    const { creatureId } = await addGoblin(mill, YARD);
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
    expect(await summon(mill, "owl")).toMatchObject({ ok: true, message: "Сова" });
    const [, [, [place]]] = await findPlaces(mill) as [string, Vec3Mm[]][];
    expect(Math.hypot(place[0] - YARD[0], place[2] - YARD[2])).toBeGreaterThanOrEqual(500);
  });

  it("інший гравець бачить фігуру, а здібностей, ключа й хітів — ні", async () => {
    const { mill, arwen, borin } = await createTable();
    expect(await summon(mill, "owl")).toMatchObject({ ok: true });
    const [{ id }] = await listCreatures(mill.sceneId);
    const [own, others] = await Promise.all([arwen, borin].map(async ({ userId }) => (await look(mill, userId)).actors.find(({ key }) => key === `creature:${id}`)!));
    expect([own.canMove, Boolean(own.ability)]).toEqual([true, true]);
    expect([others.canMove, others.ability]).toEqual([false, undefined]);
    for (const hidden of ["creatureKey", "hpMax", "hpCurrent", "controllerMemberId", "ruleset"]) expect(JSON.stringify(others)).not.toContain(hidden);
  });

  it("копія кампанії несе істоту на її місце, але без господаря", async () => {
    const mill = await openYard();
    expect(await summon(mill, "owl")).toMatchObject({ ok: true });
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const creatures = await prisma.gameMapCreature.findMany({ where: { gameSessionId: copied.value.id }, include: { worldActors: true } });
    expect(creatures).toMatchObject([{ creatureKey: "owl", controllerMemberId: null, worldActors: [{ xMm: YARD[0], zMm: YARD[2] }] }]);
  });
});
