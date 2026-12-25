import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));
/// Гонки тут — як між двома процесами сервера: черга лише в памʼяті одного, тож захищати мусить база.
vi.mock("@/server/db/game-world-queue", () => ({ createQueue: () => (_sceneId: number, run: () => unknown) => run() }));

import type { WorldCue } from "@/rules/world3d/cue";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { buildWallVolume, findWall } from "@/rules/world3d/spells/wall-forms";
import { findCastShape, findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { endCombat, startCombat } from "@/server/db/game-combat";
import { cancelGameRoll, insertGameRollEvent } from "@/server/db/game-roll-events";
import { setMapCreatureController } from "@/server/db/game-map-creatures";
import { createGameScene } from "@/server/db/game-scenes";
import { subscribeToGameSession } from "@/server/db/game-session-signals";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { bindMemberPers } from "@/server/db/game-sessions";
import { changeConcentration, endPersEffectsAfterRest } from "@/server/db/pers-effect-change";
import { addGoblin, buildMove, createMill, createPers, createUser, hearRoom, look, planOnClient, resetWorlds, send, type Draftless, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const [HERE, BESIDE, ACROSS]: Vec3Mm[] = [[-15_000, 0, 5400], [-15_000, 0, 3800], [-15_000, 0, 10_500]];
/// Між героями й дальнім краєм подвірʼя: повз стіну ще є обхід.
const LINE: Vec3Mm[] = [[-18_000, 0, 8000], [-12_000, 0, 8000]];
const buildWall = (spell: string, points: readonly Vec3Mm[] = LINE): SpellVolume => {
  const { forms, isOneSided } = findWall("RULES_2014", spell)!;
  return { ...buildWallVolume(forms[0], points), ...(isOneSided ? { side: 1 as const } : {}) };
};
const FAR_IN_FOG: Vec3Mm = [-15_000, 0, 13_000];
const LINE_MIDDLE: Vec3Mm = [-15_000, 0, 8000];
const HERE_TOO: Vec3Mm = [-16_500, 0, 5400];
const BEHIND_WALL: Vec3Mm = [-5900, 1000, -500];
const buildRound = (spell: string, origin: Vec3Mm, sizeFeet = findSpatialProfile("RULES_2014", spell)!.shape!.sizeFeet): SpellVolume => {
  const { isFromCaster: _, ...shape } = findCastShape("RULES_2014", spell, { name: spell, shape: "circle", sizeFeet });
  return { ...shape, origin: [...origin] } as SpellVolume;
};
const GREASE: SpellVolume = { ...findSpatialProfile("RULES_2014", "grease")!.shape!, origin: LINE_MIDDLE };
const SPIKES: SpellVolume = { shape: "cylinder", origin: [-15_000, 0, 8000], sizeFeet: 20, heightFeet: 5 };

type Hero = { userId: number; persId: number; memberId: number; actor: { kind: "hero"; memberId: number } };
type Casting = Extract<Draftless<WorldCommand>, { kind: "zone-cast" }>;

async function learn(persId: number, engNames: readonly string[]) {
  const spells = await prisma.spell.findMany({ where: { engName: { in: [...engNames] }, ruleset: "RULES_2014" }, select: { spellId: true } });
  expect(spells).toHaveLength(engNames.length);
  await prisma.persSpell.createMany({ data: spells.map(({ spellId }) => ({ persId, spellId, learnedAtLevel: 3 })) });
}

async function createTable() {
  const mill = await createMill();
  const friend = await createUser("friend");
  await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: friend.id, role: "PLAYER" } });
  await bindMemberPers(mill.sessionId, friend.id, await createPers(friend.id, "Борін"));
  const members = await prisma.gameSessionMember.findMany({ where: { gameSessionId: mill.sessionId, persId: { not: null } }, select: { id: true, persId: true, userId: true } });
  const findHero = (userId: number): Hero => {
    const member = members.find((row) => row.userId === userId)!;
    return { userId, persId: member.persId!, memberId: member.id, actor: { kind: "hero", memberId: member.id } };
  };
  const [arwen, borin] = [findHero(mill.player.id), findHero(friend.id)];
  for (const [hero, goal] of [[arwen, HERE], [borin, BESIDE]] as const) {
    expect(await send(mill, mill.gm.id, { kind: "place", actor: hero.actor, goal: [...goal] })).toMatchObject({ ok: true });
    await learn(hero.persId, ["Wall of Fire", "Wall of Force", "Spike Growth", "Moonbeam", "Cloudkill", "Flaming Sphere", "Fog Cloud", "Grease"]);
  }
  return { mill, arwen, borin };
}

const buildCast = (actor: Casting["actor"], spell: string, volume: SpellVolume, rollKey: string | null = null): Casting => ({ kind: "zone-cast", actor, spell, volume, rollKey });
const cast = (mill: Mill, hero: Hero, spell: string, volume: SpellVolume, rollKey: string | null = null) => send(mill, hero.userId, buildCast(hero.actor, spell, volume, rollKey));
const castOk = async (...args: Parameters<typeof cast>) => expect(await cast(...args)).toMatchObject({ ok: true });
const see = async (mill: Mill, userId: number) => (await look(mill, userId)).zones;
const listOwnSizes = async (mill: Mill, { userId }: Hero) => (await see(mill, userId)).map(({ volume }) => volume.sizeFeet);
const countZones = () => prisma.gameWorldZone.count();
const findSpellId = async (engName: string) => (await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName, ruleset: "RULES_2014" } } })).spellId;

async function roll(mill: Mill, hero: Omit<Hero, "persId" | "actor"> & { persId: number | null }, visibility: "PUBLIC" | "SELF" | "SECRET" = "PUBLIC", cue: Partial<WorldCue> | null = {}) {
  const idempotencyKey = randomUUID();
  const worldCue: WorldCue = { sceneId: mill.sceneId, from: `hero:${hero.memberId}`, spell: "Wall of Fire", volume: buildWall("wall-of-fire"), ruleset: "RULES_2014", ...cue };
  const rolled = { d20Mode: null, modeSources: [], groups: [{ sides: 8, values: [3, 4, 5, 6, 7] }], extra: [], bonus: 0, total: 25, check: null, ...(cue ? { worldCue } : {}) };
  const added = await insertGameRollEvent(mill.sessionId, hero.userId, { idempotencyKey, visibility, source: "CHARACTER", persId: hero.persId, label: "Стіна вогню — шкода", roll: rolled, rolledAt: new Date(), target: null });
  if (!added.ok) throw new Error(added.error);
  return { key: idempotencyKey, seq: added.value.seq };
}

async function giveTurn(mill: Mill, persId: number) {
  const { id } = await prisma.gameCombatant.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, persId } });
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: id } });
}

async function hideForce(mill: Mill) {
  const goblin = await addGoblin(mill, [-15_000, 0, 6800]);
  expect(await send(mill, mill.gm.id, buildCast(goblin, "wall-of-force", buildWall("wall-of-force")))).toMatchObject({ ok: true });
  const [zone] = await see(mill, mill.gm.id);
  expect(await send(mill, mill.gm.id, { kind: "zone-show", zoneId: zone.id, isShown: false })).toMatchObject({ ok: true });
  return zone.id;
}

describe("Тривалі зони світу", () => {
  it("два заклиначі тримають ту саму стіну: кінець концентрації одного прибирає лише його зону", async () => {
    const { mill, arwen, borin } = await createTable();
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    await castOk(mill, borin, "wall-of-fire", buildWall("wall-of-fire", [[-18_000, 0, 1000], [-12_000, 0, 1000]]));
    expect((await see(mill, mill.gm.id)).map(({ ownerKey, isConcentration }) => [ownerKey, isConcentration])).toEqual([[`hero:${arwen.memberId}`, true], [`hero:${borin.memberId}`, true]]);
    expect(await prisma.persEffect.count({ where: { effectKey: "CONCENTRATION", spellId: await findSpellId("Wall of Fire") } })).toBe(2);

    const room = await hearRoom(mill.sessionId);
    await changeConcentration(arwen.persId, null);
    await room.expectHeard([expect.objectContaining({ worldSceneId: mill.sceneId, isGmOnly: false }), expect.anything()]);
    expect((await see(mill, mill.gm.id)).map(({ ownerKey }) => ownerKey)).toEqual([`hero:${borin.memberId}`]);
    await changeConcentration(borin.persId, await findSpellId("Haste"));
    expect(await countZones()).toBe(0);
  });

  it("нове закляття з концентрацією замінює власну зону, а не чужу", async () => {
    const { mill, arwen, borin } = await createTable();
    await castOk(mill, borin, "spike-growth", SPIKES);
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    await castOk(mill, arwen, "wall-of-force", buildWall("wall-of-force"));
    expect((await see(mill, mill.gm.id)).map(({ spell, ownerKey }) => [spell, ownerKey])).toEqual([["spike-growth", `hero:${borin.memberId}`], ["wall-of-force", `hero:${arwen.memberId}`]]);
    await endPersEffectsAfterRest(borin.persId, "SHORT");
    await prisma.pers.update({ where: { persId: arwen.persId }, data: { currentHp: 0 } });
    expect(await see(mill, mill.gm.id)).toEqual([]);
  });

  it("хто увійшов посеред бою, бачить зону з першим знімком", async () => {
    const { mill, arwen } = await createTable();
    await startCombat(mill.sessionId, mill.gm.id);
    await giveTurn(mill, arwen.persId);
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatRound: 4 } });
    const late = await createUser("late");
    await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: late.id, role: "PLAYER" } });
    await bindMemberPers(mill.sessionId, late.id, await createPers(late.id, "Ліра"));
    const { id: memberId } = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, userId: late.id } });
    await send(mill, mill.gm.id, { kind: "place", actor: { kind: "hero", memberId }, goal: [-13_000, 0, 5000] });
    expect(await see(mill, late.id)).toEqual([expect.objectContaining({ spell: "wall-of-fire", name: "Стіна вогню", remains: { rounds: 7 }, canRemove: false, volume: buildWall("wall-of-fire") })]);
  });

  it("час зони спливає раундами, а після бою — годинником", async () => {
    const { mill, arwen } = await createTable();
    await startCombat(mill.sessionId, mill.gm.id);
    await giveTurn(mill, arwen.persId);
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatRound: 9 } });
    expect((await see(mill, arwen.userId))[0].remains).toEqual({ rounds: 2 });
    expect(await endCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    const { remains } = (await see(mill, arwen.userId))[0];
    expect(remains && "ms" in remains && remains.ms).toBeGreaterThan(9000);
    expect(remains && "ms" in remains && remains.ms).toBeLessThanOrEqual(12_000);
    await prisma.gameWorldZone.updateMany({ data: { startedAt: new Date(Date.now() - 61_000) } });
    expect(await see(mill, arwen.userId)).toEqual([]);
    expect(await countZones()).toBe(0);
  });

  it("скасований кидок прибирає саме свою зону, а після скасування її вже не поставити", async () => {
    const { mill, arwen, borin } = await createTable();
    const [first, second, late] = [await roll(mill, arwen), await roll(mill, borin), await roll(mill, arwen)];
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"), first.key);
    await castOk(mill, borin, "wall-of-fire", buildWall("wall-of-fire"), second.key);
    expect(await cast(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"), second.key)).toMatchObject({ ok: false, reason: "gone" });
    expect(await cancelGameRoll(mill.sessionId, mill.gm.id, first.seq)).toMatchObject({ ok: true });
    expect((await see(mill, mill.gm.id)).map(({ ownerKey }) => ownerKey)).toEqual([`hero:${borin.memberId}`]);
    await cancelGameRoll(mill.sessionId, mill.gm.id, late.seq);
    expect(await cast(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"), late.key)).toMatchObject({ ok: false, reason: "gone", message: "Кидок цього заклинання скасовано" });
  });

  it("чужий, не того закляття, сцени чи заклинача кидок зони не ставить", async () => {
    const { mill, arwen, borin } = await createTable();
    const wall = buildWall("wall-of-fire");
    const strange = [
      await roll(mill, borin),
      await roll(mill, arwen, "PUBLIC", null),
      await roll(mill, arwen, "PUBLIC", { spell: "Wall of Force" }),
      await roll(mill, arwen, "PUBLIC", { spell: null }),
      await roll(mill, arwen, "PUBLIC", { sceneId: mill.sceneId + 1 }),
    ];
    for (const { key } of strange) expect(await cast(mill, arwen, "wall-of-fire", wall, key)).toMatchObject({ ok: false, reason: "gone" });
    const gm = { userId: mill.gm.id, memberId: borin.memberId, persId: null };
    expect(await cast(mill, { ...arwen, userId: gm.userId }, "wall-of-fire", wall, (await roll(mill, gm)).key)).toMatchObject({ ok: false, reason: "gone" });
    expect(await countZones()).toBe(0);
    await castOk(mill, arwen, "wall-of-fire", wall, (await roll(mill, arwen, "PUBLIC", { from: null })).key);
  });

  it("повтор тієї самої команди не ставить другої зони", async () => {
    const { mill, arwen } = await createTable();
    const { key } = await roll(mill, arwen);
    const order = buildCast(arwen.actor, "wall-of-fire", buildWall("wall-of-fire"), key);
    const replies = await Promise.all([send(mill, arwen.userId, order, key), send(mill, arwen.userId, order, key)]);
    expect(replies.some(({ ok }) => ok)).toBe(true);
    expect(await send(mill, arwen.userId, order, key)).toMatchObject({ ok: true });
    expect(await countZones()).toBe(1);
    expect(await send(mill, arwen.userId, order)).toMatchObject({ ok: false });
  });

  it("чужим героєм, чужим закляттям, задовгою стіною чи задалеко зони не поставити", async () => {
    const { mill, arwen, borin } = await createTable();
    expect(await send(mill, arwen.userId, buildCast(borin.actor, "wall-of-fire", buildWall("wall-of-fire")))).toMatchObject({ reason: "forbidden" });
    expect(await cast(mill, arwen, "wall-of-stone", buildWall("wall-of-stone"))).toMatchObject({ reason: "forbidden", message: "У героя немає цього заклинання" });
    expect(await cast(mill, arwen, "fireball", SPIKES)).toMatchObject({ reason: "invalid" });
    expect(await cast(mill, arwen, "wall-of-fire", buildWall("wall-of-fire", [[-30_000, 0, 8000], [-10_000, 0, 8000]]))).toMatchObject({ reason: "invalid" });
    expect(await cast(mill, arwen, "wall-of-fire", buildWall("wall-of-fire", [[-15_000, 0, 60_000], [-12_000, 0, 60_000]]))).toMatchObject({ reason: "out_of_range" });
    expect(await countZones()).toBe(0);
  });

  it("прибирає зону власник або майстер, інший гравець — ні", async () => {
    const { mill, arwen, borin } = await createTable();
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    const [{ id: zoneId }] = await see(mill, borin.userId);
    expect(await send(mill, borin.userId, { kind: "zone-remove", zoneId })).toMatchObject({ reason: "forbidden" });
    expect(await send(mill, borin.userId, { kind: "zone-show", zoneId, isShown: false })).toMatchObject({ reason: "forbidden" });
    expect(await send(mill, arwen.userId, { kind: "zone-remove", zoneId })).toMatchObject({ ok: true });
    expect(await see(mill, mill.gm.id)).toEqual([]);
  });

  it("про кінець видимої зони стіл чує один раз", async () => {
    const { mill, arwen } = await createTable();
    await castOk(mill, arwen, "grease", GREASE);
    const [{ id: zoneId }] = await see(mill, arwen.userId);
    const room = await hearRoom(mill.sessionId);
    expect(await send(mill, arwen.userId, { kind: "zone-remove", zoneId })).toMatchObject({ ok: true });
    await room.expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: false, ownerUserIds: [] }]);
  });

  it("пересуває зону власник або майстер: форма та сама, далі за правило чи не в той бік — ні", async () => {
    const { mill, arwen, borin } = await createTable();
    const beam = buildRound("moonbeam", LINE_MIDDLE);
    await castOk(mill, arwen, "moonbeam", beam);
    const [{ id: zoneId }] = await see(mill, borin.userId);
    const move = (userId: number, goal: Vec3Mm, id = zoneId) => send(mill, userId, { kind: "zone-move", zoneId: id, goal: [...goal] });
    expect(await move(borin.userId, HERE)).toMatchObject({ reason: "forbidden" });
    expect(await move(arwen.userId, [-15_000, 0, 28_000])).toMatchObject({ reason: "blocked", message: "Задалеко: за раз 60 фт" });
    const room = await hearRoom(mill.sessionId);
    expect(await move(arwen.userId, ACROSS)).toMatchObject({ ok: true });
    await room.expectHeard([expect.objectContaining({ worldSceneId: mill.sceneId, isGmOnly: false })]);
    expect((await see(mill, borin.userId)).map(({ id, volume }) => [id, volume])).toEqual([[zoneId, { ...beam, origin: [...ACROSS] }]]);
    expect(await move(mill.gm.id, HERE)).toMatchObject({ ok: true });

    await castOk(mill, arwen, "cloudkill", buildRound("cloudkill", ACROSS));
    const [cloud] = await see(mill, arwen.userId);
    expect(await move(arwen.userId, [-15_000, 0, 9000], cloud.id)).toMatchObject({ reason: "blocked", message: "Ця зона рухається лише геть від заклинача" });
    expect(await move(arwen.userId, [-15_000, 0, 13_000], cloud.id)).toMatchObject({ ok: true });
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    const [wall] = await see(mill, arwen.userId);
    expect(await move(arwen.userId, HERE, wall.id)).toMatchObject({ reason: "invalid" });
  });

  it.each([["moonbeam", buildRound("moonbeam", LINE_MIDDLE)], ["cloudkill", buildRound("cloudkill", LINE_MIDDLE)]] as const)("під землю й за край світу зону не заведе ні гравець, ні майстер: %s", async (spell, volume) => {
    const { mill, arwen } = await createTable();
    await castOk(mill, arwen, spell, volume);
    const [{ id: zoneId, volume: placed }] = await see(mill, arwen.userId);
    const [x, y, z] = placed.origin;
    for (const userId of [arwen.userId, mill.gm.id]) expect(await send(mill, userId, { kind: "zone-move", zoneId, goal: [x, y - 2800, z + 500] })).toMatchObject({ reason: "blocked", message: "Тут край світу або глибина під землею" });
    // Зона, яку завели за край раніше, далі не йде.
    await prisma.gameWorldZone.update({ where: { id: zoneId }, data: { volume: { ...placed, origin: [-41_000, 0, z] } } });
    expect(await send(mill, arwen.userId, { kind: "zone-move", zoneId, goal: [-43_000, 0, z] })).toMatchObject({ reason: "blocked" });
    expect((await see(mill, arwen.userId))[0].volume.origin).toEqual([-41_000, 0, z]);
  });

  it("обраний варіант зона памʼятає і після руху, а чужого варіанта сервер не бере", async () => {
    const { mill, arwen, borin } = await createTable();
    await learn(arwen.persId, ["Healing Spirit"]);
    const spirit: SpellVolume = { ...findSpatialProfile("RULES_2014", "healing-spirit")!.shape!, origin: LINE_MIDDLE };
    const order = buildCast(arwen.actor, "healing-spirit", spirit);
    expect(await send(mill, arwen.userId, { ...order, choice: "FIRE" })).toMatchObject({ reason: "invalid", message: "Заклинання не має такого варіанта" });
    expect(await countZones()).toBe(0);
    expect(await send(mill, arwen.userId, { ...order, choice: "beast" })).toMatchObject({ ok: true });
    expect(await prisma.persEffect.findFirstOrThrow({ where: { persId: arwen.persId, effectKey: "CONCENTRATION" } })).toMatchObject({ spellChoice: "beast" });
    const [{ id: zoneId, choice, volume }] = await see(mill, borin.userId);
    expect([choice, volume]).toEqual(["beast", spirit]);
    expect(await send(mill, arwen.userId, { kind: "zone-move", zoneId, goal: [...ACROSS] })).toMatchObject({ ok: true });
    expect((await see(mill, borin.userId))[0]).toMatchObject({ choice: "beast", volume: { ...spirit, origin: [...ACROSS] } });

    await castOk(mill, arwen, "healing-spirit", spirit);
    expect((await see(mill, borin.userId))[0]).not.toHaveProperty("choice");
  });

  it("у бою гравець рухає зону лише у свій хід", async () => {
    const { mill, arwen, borin } = await createTable();
    await startCombat(mill.sessionId, mill.gm.id);
    await giveTurn(mill, arwen.persId);
    await castOk(mill, arwen, "moonbeam", buildRound("moonbeam", LINE_MIDDLE));
    const [{ id: zoneId }] = await see(mill, arwen.userId);
    const move = async (turnPersId: number) => {
      await giveTurn(mill, turnPersId);
      return send(mill, arwen.userId, { kind: "zone-move", zoneId, goal: [...ACROSS] });
    };
    expect(await move(borin.persId)).toMatchObject({ reason: "out_of_turn" });
    expect(await move(arwen.persId)).toMatchObject({ ok: true });
  });

  it("два рухи тієї самої зони водночас: другий міряє вже від нового місця", async () => {
    const { mill, arwen } = await createTable();
    await castOk(mill, arwen, "moonbeam", buildRound("moonbeam", LINE_MIDDLE));
    const [{ id: zoneId }] = await see(mill, arwen.userId);
    const goals: Vec3Mm[] = [[-15_000, 0, -9000], [-15_000, 0, 25_000]];
    const replies = await Promise.all(goals.map((goal) => send(mill, arwen.userId, { kind: "zone-move", zoneId, goal: [...goal] })));
    expect(replies.filter(({ ok }) => ok)).toHaveLength(1);
    expect((await see(mill, arwen.userId))[0].volume.origin).toEqual(goals[replies.findIndex(({ ok }) => ok)]);
  });

  it("копія кампанії зон не несе", async () => {
    const { mill, arwen } = await createTable();
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    expect(await prisma.gameWorldZone.count({ where: { world: { scene: { sessionId: copied.value.id } } } })).toBe(0);
    expect(await countZones()).toBe(1);
  });
});

describe("Кому, де й скільки зон можна поставити", () => {
  it("гравець накладає своєю істотою лише те, що вона знає", async () => {
    const { mill, arwen } = await createTable();
    const goblin = await addGoblin(mill, [-15_000, 0, 6800]);
    expect(await setMapCreatureController(mill.sessionId, mill.gm.id, goblin.creatureId, arwen.memberId)).toMatchObject({ ok: true });
    for (const spell of ["wall-of-force", "wall-of-stone"]) expect(await send(mill, arwen.userId, buildCast(goblin, spell, buildWall(spell)))).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await countZones()).toBe(0);
    expect(await send(mill, mill.gm.id, buildCast(goblin, "wall-of-force", buildWall("wall-of-force")))).toMatchObject({ ok: true });
  });

  it("за глухою стіною, під землею, в повітрі й поза світом зона не стає; майстрові перешкода лише нагадує", async () => {
    const { mill, arwen } = await createTable();
    const wrong: Record<string, Vec3Mm> = { "під землею": [-15_000, -20_000, 5400], "за стіною": [BEHIND_WALL[0], 0, BEHIND_WALL[2]], "у повітрі": [-15_000, 40_000, 5400], "поза світом": [-60_000, 0, 5400] };
    const goblin = await addGoblin(mill, HERE_TOO);
    for (const [place, origin] of Object.entries(wrong)) {
      const volume = { ...SPIKES, origin };
      expect(await cast(mill, arwen, "spike-growth", volume), place).toMatchObject({ ok: false });
      expect(await send(mill, mill.gm.id, buildCast(goblin, "spike-growth", volume)), `майстер ${place}`).toMatchObject({ ok: place === "за стіною" });
    }
    expect(await countZones()).toBe(1);
  });

  it.each([
    ["чарівник 5-го рівня, що витратив усі слоти", "WIZARD_2014", 5, 60],
    ["паладин 5-го рівня", "PALADIN_2014", 5, 40],
    ["чорнокнижник 5-го рівня зі слотами пакту", "WARLOCK_2014", 5, 60],
    ["чарівник 17-го рівня", "WIZARD_2014", 17, 180],
    ["воїн без слотів", "FIGHTER_2014", 5, 20],
  ] as const)("туман росте до найвищого слота героя: %s", async (_name, className, level, top) => {
    const { mill, arwen } = await createTable();
    const { classId } = await prisma.class.findFirstOrThrow({ where: { name: className } });
    await prisma.pers.update({ where: { persId: arwen.persId }, data: { classId, level, currentSpellSlots: [], currentPactSlots: 0 } });
    await castOk(mill, arwen, "fog-cloud", buildRound("fog-cloud", LINE_MIDDLE));
    await castOk(mill, arwen, "fog-cloud", buildRound("fog-cloud", LINE_MIDDLE, top));
    expect(await listOwnSizes(mill, arwen)).toEqual([top]);
    if (top < 180) {
      expect(await cast(mill, arwen, "fog-cloud", buildRound("fog-cloud", LINE_MIDDLE, top + 20))).toMatchObject({ ok: false, reason: "forbidden", message: expect.stringContaining(`слот ${top / 20 + 1}-го рівня`) });
      expect(await listOwnSizes(mill, arwen)).toEqual([top]);
    }
    for (const sizeFeet of [30, 200]) expect(await cast(mill, arwen, "fog-cloud", buildRound("fog-cloud", LINE_MIDDLE, sizeFeet))).toMatchObject({ reason: "invalid" });
  });

  it("майстер ставить туман будь-якого слота і за героя без слотів, і за істоту", async () => {
    const { mill, arwen } = await createTable();
    const goblin = await addGoblin(mill, HERE_TOO);
    for (const actor of [arwen.actor, goblin]) expect(await send(mill, mill.gm.id, buildCast(actor, "fog-cloud", buildRound("fog-cloud", LINE_MIDDLE, 180)))).toMatchObject({ ok: true });
    expect(await listOwnSizes(mill, arwen)).toEqual([180, 180]);
  });

  it("стара зона з іншої сцени зникає, і ту сцену теж попереджено", async () => {
    const { mill } = await createTable();
    const second = await createGameScene(mill.sessionId, mill.gm.id, "Млин 2", { kind: "world", template: "mill" });
    if (!second.ok) throw new Error(second.error);
    const other = { ...mill, sceneId: second.value.id };
    expect(await send(mill, mill.player.id, buildCast(mill.actor, "spike-growth", SPIKES))).toMatchObject({ ok: true });
    expect(await send(other, mill.gm.id, { kind: "place", actor: mill.actor, goal: [...HERE] })).toMatchObject({ ok: true });
    const heard: (number | null | undefined)[] = [];
    await (await hearRoom(mill.sessionId)).expectHeard([]);
    const stop = subscribeToGameSession(mill.sessionId, ({ worldSceneId }) => heard.push(worldSceneId));
    expect(await send(other, mill.gm.id, buildCast(mill.actor, "moonbeam", buildRound("moonbeam", LINE_MIDDLE)))).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(heard).toEqual(expect.arrayContaining([mill.sceneId, other.sceneId])), 5000);
    stop();
    expect([(await look(mill, mill.gm.id)).zones.length, (await look(other, mill.gm.id)).zones.length]).toEqual([0, 1]);
  });

  it("непритомний герой чи не у свій хід зони не ставить, і лист про це не знає", async () => {
    const { mill, arwen, borin } = await createTable();
    const countConcentration = () => prisma.persEffect.count({ where: { persId: arwen.persId, effectKey: "CONCENTRATION" } });
    const setHp = (currentHp: number) => prisma.pers.update({ where: { persId: arwen.persId }, data: { currentHp } });
    await setHp(0);
    expect(await cast(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"))).toMatchObject({ ok: false, reason: "blocked" });
    await setHp(10);
    await startCombat(mill.sessionId, mill.gm.id);
    await giveTurn(mill, borin.persId);
    expect(await cast(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"))).toMatchObject({ ok: false, reason: "out_of_turn" });
    expect([await countZones(), await countConcentration()]).toEqual([0, 0]);
    await giveTurn(mill, arwen.persId);
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    expect([await countZones(), await countConcentration()]).toEqual([1, 1]);
  });

  it("гарячий бік стіни вогню лишається в зоні, а в силової стіни боку немає", async () => {
    const { mill, arwen } = await createTable();
    await castOk(mill, arwen, "wall-of-fire", { ...buildWall("wall-of-fire"), side: -1 });
    expect((await see(mill, arwen.userId))[0].volume.side).toBe(-1);
    expect(await cast(mill, arwen, "wall-of-force", { ...buildWall("wall-of-force"), side: 1 })).toMatchObject({ reason: "invalid" });
  });

  it("нової стіни вогню без обраного боку немає ні в гравця, ні в майстра, а давня лишається двобічною", async () => {
    const { mill, arwen } = await createTable();
    const { side: _, ...sideless } = buildWall("wall-of-fire");
    for (const userId of [arwen.userId, mill.gm.id]) {
      expect(await send(mill, userId, buildCast(arwen.actor, "wall-of-fire", sideless))).toMatchObject({ ok: false, reason: "invalid", message: "Оберіть, який бік стіни палить" });
    }
    expect(await countZones()).toBe(0);
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"));
    await prisma.gameWorldZone.updateMany({ data: { volume: sideless as object } });
    const [old] = await see(mill, arwen.userId);
    expect(old.volume).toEqual(sideless);
    expect(await send(mill, arwen.userId, { kind: "zone-remove", zoneId: old.id })).toMatchObject({ ok: true });
  });

  it("на одного заклинача й на сцену є межа", async () => {
    const { mill, arwen, borin } = await createTable();
    for (let count = 0; count < 12; count++) await castOk(mill, arwen, "grease", GREASE);
    expect(await cast(mill, arwen, "grease", GREASE)).toMatchObject({ reason: "blocked", message: expect.stringContaining("12") });
    const { id: _, ...row } = await prisma.gameWorldZone.findFirstOrThrow();
    await prisma.gameWorldZone.createMany({ data: Array.from({ length: 47 }, () => ({ ...row, volume: row.volume as object, ownerMemberId: null })) });
    await castOk(mill, borin, "grease", GREASE);
    expect(await cast(mill, borin, "grease", GREASE)).toMatchObject({ reason: "blocked", message: expect.stringContaining("забагато") });
    expect(await countZones()).toBe(60);
  });
});

describe("Зони в маршруті: сервер і екран рахують однаково", () => {
  it("важка місцевість дорожчає однаково", async () => {
    const { mill, arwen, borin } = await createTable();
    const before = await planOnClient(mill, arwen.userId, ACROSS);
    await castOk(mill, borin, "spike-growth", SPIKES);
    const shown = await planOnClient(mill, arwen.userId, ACROSS);
    expect(shown.plan.costMm).toBeGreaterThan(before.plan.costMm * 1.2);
    expect(shown.card.slowdowns).toEqual([{ reason: "terrain", factor: 2 }]);
    expect(await send(mill, arwen.userId, await buildMove(mill, arwen.userId, ACROSS))).toMatchObject({ ok: true });
    const { move } = (await look(mill, arwen.userId)).actors.find(({ key }) => key === `hero:${arwen.memberId}`)!;
    expect(move?.points).toEqual(shown.path.points);
  });

  it("видиму силову стіну обходять обидва, а місце в ній не годиться", async () => {
    const { mill, arwen, borin } = await createTable();
    const before = await planOnClient(mill, arwen.userId, ACROSS);
    await castOk(mill, borin, "wall-of-force", buildWall("wall-of-force"));
    const shown = await planOnClient(mill, arwen.userId, ACROSS);
    expect(shown.plan.costMm).toBeGreaterThan(before.plan.costMm);
    await expect(planOnClient(mill, arwen.userId, [-15_000, 0, 8000])).rejects.toThrow();
    expect(await send(mill, arwen.userId, await buildMove(mill, arwen.userId, [-15_000, 0, 8000]))).toMatchObject({ ok: false });
    expect(await send(mill, arwen.userId, await buildMove(mill, arwen.userId, ACROSS))).toMatchObject({ ok: true });
    const { move } = (await look(mill, arwen.userId)).actors.find(({ key }) => key === `hero:${arwen.memberId}`)!;
    expect(move?.points).toEqual(shown.path.points);
  });
});

describe("Таємна зона не видає себе", () => {
  it("її немає в знімку гравця, а сигнал чує лише майстер", async () => {
    const { mill, arwen } = await createTable();
    const before = await look(mill, arwen.userId);
    expect(before.zones).toEqual([]);
    const zoneId = await hideForce(mill);
    const shown = await look(mill, arwen.userId);
    expect(shown.zones).toEqual([]);
    expect(JSON.stringify(shown)).not.toContain("wall-of-force");
    expect((await see(mill, mill.gm.id)).map(({ id, isHidden }) => [id, isHidden])).toEqual([[zoneId, true]]);

    const room = await hearRoom(mill.sessionId);
    expect(await send(mill, mill.gm.id, { kind: "zone-remove", zoneId })).toMatchObject({ ok: true });
    await room.expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: true, ownerUserIds: [] }]);
  });

  it("про кінець таємної зони гравця майстер і власник чують один раз", async () => {
    const { mill, arwen } = await createTable();
    await castOk(mill, arwen, "grease", GREASE);
    await prisma.gameWorldZone.updateMany({ data: { isHidden: true } });
    const [{ id: zoneId }] = await see(mill, arwen.userId);
    const room = await hearRoom(mill.sessionId);
    expect(await send(mill, mill.gm.id, { kind: "zone-remove", zoneId })).toMatchObject({ ok: true });
    await room.expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: true, ownerUserIds: [arwen.userId] }]);
  });

  it("маршрут крізь неї той самий, що й без неї, — і на екрані, і на сервері", async () => {
    const { mill, arwen, borin } = await createTable();
    const plain = await planOnClient(mill, borin.userId, ACROSS);
    await hideForce(mill);
    const free = await planOnClient(mill, arwen.userId, ACROSS);
    expect(plain.plan.turns).toBe(free.plan.turns);
    const reply = await send(mill, arwen.userId, await buildMove(mill, arwen.userId, ACROSS));
    expect(reply).toMatchObject({ ok: true });
    expect(JSON.stringify(reply)).not.toMatch(/стін|зон/iu);
    const { at, move } = (await look(mill, arwen.userId)).actors.find(({ key }) => key === `hero:${arwen.memberId}`)!;
    expect(findDistanceMm(at, ACROSS)).toBeLessThan(700);
    expect(move?.points).toEqual(free.path.points);
  });

  it("спроба її прибрати чи посунути відповідає так само, як про неіснуючу", async () => {
    const { mill, arwen } = await createTable();
    const zoneId = await hideForce(mill);
    const [real, missing] = [await send(mill, arwen.userId, { kind: "zone-remove", zoneId }), await send(mill, arwen.userId, { kind: "zone-remove", zoneId: zoneId + 1000 })];
    expect(real).toEqual(missing);
    expect(real).toMatchObject({ ok: false, reason: "gone" });
    const move = (id: number) => send(mill, arwen.userId, { kind: "zone-move", zoneId: id, goal: [...HERE] });
    expect([await move(zoneId), await move(zoneId + 1000)]).toEqual([missing, missing]);
    expect(await countZones()).toBe(1);
  });

  it("зона з таємного кидка видна лише його автору й майстрові, доки її не покажуть", async () => {
    const { mill, arwen, borin } = await createTable();
    const secret = await roll(mill, arwen, "SECRET");
    await castOk(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"), secret.key);
    expect([await see(mill, arwen.userId), await see(mill, mill.gm.id), await see(mill, borin.userId)].map((zones) => zones.length)).toEqual([1, 1, 0]);
    const [{ id: zoneId }] = await see(mill, mill.gm.id);
    await send(mill, mill.gm.id, { kind: "zone-show", zoneId, isShown: true });
    expect(await see(mill, borin.userId)).toHaveLength(1);
    const own = await roll(mill, arwen, "SELF");
    expect(await cast(mill, arwen, "wall-of-fire", buildWall("wall-of-fire"), own.key)).toMatchObject({ ok: false, reason: "forbidden", message: expect.stringContaining("бачите лише ви") });
  });
});

describe("Туман як перешкода зору", () => {
  it("гравець не дістає того, хто в тумані, а сам туман бачить; прихований туман не видає себе нічим", async () => {
    const { mill, arwen } = await createTable();
    const { settings } = (await look(mill, mill.gm.id)).document!;
    const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...settings, sight: "heroes" });
    if (!saved.ok) throw new Error(saved.reason);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
    const goblin = await addGoblin(mill, FAR_IN_FOG);
    const isGoblinSeen = async (userId: number) => (await look(mill, userId)).actors.some(({ key }) => key === `creature:${goblin.creatureId}`);
    expect([await isGoblinSeen(arwen.userId), await isGoblinSeen(mill.gm.id)]).toEqual([true, true]);

    expect(await send(mill, mill.gm.id, buildCast(goblin, "fog-cloud", buildRound("fog-cloud", FAR_IN_FOG)))).toMatchObject({ ok: true });
    const [{ id: zoneId }] = await see(mill, mill.gm.id);
    expect([await isGoblinSeen(arwen.userId), await isGoblinSeen(mill.gm.id)]).toEqual([false, true]);
    expect((await see(mill, arwen.userId)).map(({ id, ownerKey }) => [id, ownerKey])).toEqual([[zoneId, null]]);

    expect(await send(mill, mill.gm.id, { kind: "zone-show", zoneId, isShown: false })).toMatchObject({ ok: true });
    expect([await isGoblinSeen(arwen.userId), await see(mill, arwen.userId)]).toEqual([true, []]);
  });
});
