import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { GameRoll } from "@/rules/game-roll";
import type { Vec3Mm } from "@/rules/world3d/units";
import { cancelGameRoll, insertGameRollEvent, listEventsAfter, type GameRollDraft } from "@/server/db/game-roll-events";
import { bindMemberPers, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { disconnectDatabase } from "../user-data";
import { addGoblin, createMill, createPers, createUser, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));
vi.setConfig({ testTimeout: 60_000 });

const CELLAR: Vec3Mm = [-4000, -3000, -8000];
const ROAD: Vec3Mm = [-16_000, -62, 5400];
const HIDDEN_HERO = "Торвальд";
const GOBLIN = "Крук";
const DAMAGE = 3;

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function hideUnseen(mill: Mill) {
  const { document } = await look(mill, mill.gm.id);
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...document!.settings, sight: "heroes" });
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
}

/// Чаклун стоїть біля входу й не бачить погреба; у погребі — герой іншого гравця.
async function createCellar() {
  const mill = await createMill();
  const friend = await createUser("friend");
  await joinGameSessionByToken((await findGameSessionView(mill.sessionId, mill.gm.id))!.inviteToken!, friend.id);
  const persId = await createPers(friend.id, HIDDEN_HERO);
  await bindMemberPers(mill.sessionId, friend.id, persId);
  await hideUnseen(mill);
  await send(mill, mill.player.id, { kind: "enter" });
  const member = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, userId: friend.id } });
  expect(await send(mill, mill.gm.id, { kind: "enter" })).toMatchObject({ ok: true });
  expect(await send(mill, mill.gm.id, { kind: "place", actor: { kind: "hero", memberId: member.id }, goal: [...CELLAR] })).toMatchObject({ ok: true });
  return { ...mill, friend, hiddenPersId: persId };
}

/// Точка кулі й місце героя — зі справжньої партії.
const [OVER_HATCH, UNDER_HATCH]: Vec3Mm[] = [[-4905, 31, -7423], [-4900, -3000, -7400]];

type Blast = { ruleset?: "RULES_2014" | "RULES_2024"; at?: Vec3Mm; creatureIds?: number[]; persIds?: number[]; sizeFeet?: number; hasVolume?: boolean };

/// 2024: Вогняна куля вже не огинає кутів, тож стіна справді захищає.
const buildBlast = (mill: Mill, origin: Vec3Mm, { ruleset = "RULES_2024", at = [origin[0], origin[1] + 900, origin[2]], creatureIds = [], persIds = [], sizeFeet = 20, hasVolume = true }: Blast = {}): GameRollDraft => ({
  idempotencyKey: randomUUID(), visibility: "PUBLIC", source: "CHARACTER", persId: null, label: "Вогняна куля", rolledAt: new Date(), target: null,
  roll: { d20Mode: null, modeSources: [], groups: [{ sides: 6, values: [DAMAGE] }], extra: [], bonus: 0, total: DAMAGE, check: null, worldCue: { sceneId: mill.sceneId, from: `hero:${mill.actor.memberId}`, spell: "Fireball", ruleset, volume: hasVolume ? { shape: "sphere", origin: at, sizeFeet } : null } } satisfies GameRoll,
  saves: { creatureIds, persIds, dc: 30, spell: { engName: "Fireball", level: 3, ruleset }, effect: { ability: "DEX", damageType: "fire", isHalfOnSave: true } },
});

async function cast(mill: Mill, origin: Vec3Mm, blast?: Blast) {
  const inserted = await insertGameRollEvent(mill.sessionId, mill.player.id, buildBlast(mill, origin, blast));
  if (!inserted.ok) throw new Error(inserted.error);
  return inserted.value;
}

const readJournal = (mill: Mill, userId: number) => listEventsAfter(mill.sessionId, { userId, isGm: userId === mill.gm.id }, 0, 50);
const listNames = async (mill: Mill, userId: number) => (await readJournal(mill, userId)).flatMap(({ saves }) => saves?.rows.map(({ name }) => name) ?? []).sort();
const readHeroHitPoints = async (persId: number) => (await prisma.pers.findUniqueOrThrow({ where: { persId } })).currentHp;
const isWounded = async (creatureId: number) => {
  const { hpCurrent, hpMax } = await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: creatureId } });
  return hpCurrent !== null && hpCurrent < hpMax!;
};

describe("площа зачіпає й тих, кого заклинач не бачить", () => {
  it("прихований герой та істота в площі дістають шкоду, а чаклун про них не дізнається", async () => {
    const mill = await createCellar();
    const { creatureId } = await addGoblin(mill, [CELLAR[0] + 1500, CELLAR[1], CELLAR[2]]);
    const answer = await cast(mill, CELLAR);
    expect([await readHeroHitPoints(mill.hiddenPersId), await isWounded(creatureId)]).toEqual([10 - DAMAGE, true]);
    expect(await listNames(mill, mill.gm.id)).toEqual([GOBLIN, HIDDEN_HERO].sort());
    expect(await listNames(mill, mill.friend.id)).toEqual([HIDDEN_HERO]);
    const [seen] = await readJournal(mill, mill.player.id);
    expect(answer).toEqual(seen);
    expect(seen.saves).toBeNull();
    expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${GOBLIN}|${HIDDEN_HERO}|creatureId|persId|hidden`));
  });

  it("невидиму істоту на видноті площа теж зачіпає", async () => {
    const mill = await createCellar();
    const { creatureId } = await addGoblin(mill, ROAD);
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
    await cast(mill, ROAD);
    expect(await isWounded(creatureId)).toBe(true);
    expect([await listNames(mill, mill.gm.id), await listNames(mill, mill.player.id)]).toEqual([[GOBLIN], []]);
  });

  it("порожня площа й площа з самими прихованими для чаклуна однакові", async () => {
    const mill = await createCellar();
    await cast(mill, CELLAR);
    await cast(mill, ROAD);
    const [hit, empty] = (await readJournal(mill, mill.player.id)).map(({ saves, target, heroTarget, label, total, roll }) => ({ saves, target, heroTarget, label, total, keys: Object.keys(roll!) }));
    expect(await listNames(mill, mill.gm.id)).toEqual([HIDDEN_HERO]);
    expect(hit).toEqual(empty);
  });

  it("прихований за стіною шкоди не дістає", async () => {
    const mill = await createCellar();
    await cast(mill, [CELLAR[0], 0, CELLAR[2]]);
    expect(await readHeroHitPoints(mill.hiddenPersId)).toBe(10);
    expect(await listNames(mill, mill.gm.id)).toEqual([]);
  });

  it("куля над люком дістає погріб, лише поки люк відчинено", async () => {
    const mill = await createCellar();
    const hero = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, userId: mill.friend.id } });
    await send(mill, mill.gm.id, { kind: "place", actor: { kind: "hero", memberId: hero.id }, goal: [...UNDER_HATCH] });
    const blast = { ruleset: "RULES_2014", at: OVER_HATCH } as const;
    expect(await send(mill, mill.gm.id, { kind: "opening", key: "mill-hatch", state: "closed" })).toMatchObject({ ok: true });
    await cast(mill, OVER_HATCH, blast);
    expect(await readHeroHitPoints(mill.hiddenPersId)).toBe(10);
    expect(await send(mill, mill.gm.id, { kind: "opening", key: "mill-hatch", state: "open" })).toMatchObject({ ok: true });
    await cast(mill, OVER_HATCH, blast);
    expect(await readHeroHitPoints(mill.hiddenPersId)).toBe(10 - DAMAGE);
  });

  it("вгаданий номер прихованого поза площею не видає імені й не шкодить", async () => {
    const mill = await createCellar();
    const { creatureId } = await addGoblin(mill, [CELLAR[0] + 1500, CELLAR[1], CELLAR[2]]);
    await cast(mill, ROAD, { creatureIds: [creatureId], persIds: [mill.hiddenPersId] });
    expect([await readHeroHitPoints(mill.hiddenPersId), await isWounded(creatureId)]).toEqual([10, false]);
    expect(await listNames(mill, mill.gm.id)).toEqual([]);
  });

  it("видима ціль лишається за чаклуном: надісланого зачеплено, знятого — ні", async () => {
    const mill = await createCellar();
    const hit = await addGoblin(mill, ROAD);
    const spared = await addGoblin(mill, [ROAD[0] - 1000, 0, ROAD[2]]);
    await cast(mill, ROAD, { creatureIds: [hit.creatureId] });
    expect([await isWounded(hit.creatureId), await isWounded(spared.creatureId)]).toEqual([true, false]);
    expect(await listNames(mill, mill.player.id)).toHaveLength(1);
  });

  it("скасування повертає хіти, а чаклунові не називає, кому", async () => {
    const mill = await createCellar();
    const { seq } = await cast(mill, CELLAR);
    expect(await cancelGameRoll(mill.sessionId, mill.gm.id, seq)).toMatchObject({ ok: true });
    expect(await readHeroHitPoints(mill.hiddenPersId)).toBe(10);
    expect((await readJournal(mill, mill.gm.id)).at(-1)!.restoredHeroes).toEqual([{ persId: mill.hiddenPersId, name: HIDDEN_HERO, kind: "heal", amount: DAMAGE }]);
    expect((await readJournal(mill, mill.friend.id)).at(-1)!.restoredHeroes).toHaveLength(1);
    expect(JSON.stringify(await readJournal(mill, mill.player.id))).not.toMatch(new RegExp(`${HIDDEN_HERO}|restoredHeroes`));
  });

  it("кидок без площі нікого не додає", async () => {
    const mill = await createCellar();
    await cast(mill, CELLAR, { hasVolume: false });
    expect(await readHeroHitPoints(mill.hiddenPersId)).toBe(10);
  });
});
