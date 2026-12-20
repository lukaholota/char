import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getAllCreatures } from "@/lib/bestiaryData";
import { buildHomebrewEntryKey } from "@/lib/logic/homebrew-catalog";
import { MAP_CREATURE_LIMITS } from "@/rules/game-map-creatures";
import { disconnectDatabase, resetUserData } from "../user-data";

const stored = vi.hoisted(() => new Map<string, Uint8Array>());

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({
  isMediaStoreConfigured: () => true,
  putMediaObject: async (key: string, bytes: Uint8Array) => void stored.set(key, bytes),
  deleteMediaObject: async (key: string) => void stored.delete(key),
}));

import {
  bindMemberPers,
  createGameSession,
  findGameSessionView,
  joinGameSessionByToken,
  setGameSessionArchived,
  signalMapRuler,
  signalTokenDrag,
} from "@/server/db/game-sessions";
import { createGameScene, moveGameToken, moveMapTokens, transformHeroToken } from "@/server/db/game-scenes";
import { setActiveSceneMap } from "./game-scene-setup";
import { addMapCreatures, changeMapCreatureHitPoints, duplicateMapCreature, moveMapCreature, removeMapCreatures, renameMapCreature, setCreatureNameMode, setMapCreatureController, setMapCreatureCutout, setMapCreatureSize, transformMapCreature } from "@/server/db/game-map-creatures";
import { openGameSessionStream } from "@/server/game-sessions/game-session-stream";
import { setMapGroup } from "@/server/db/game-map-groups";

vi.setConfig({ testTimeout: 60_000 });

const findViewedScene = async (sessionId: number, userId: number) => (await findGameSessionView(sessionId, userId))?.viewedSceneId ?? null;

beforeEach(async () => {
  stored.clear();
  await resetUserData();
});
afterAll(disconnectDatabase);

async function createUser(label: string) {
  return prisma.user.create({ data: { email: `${label}-${randomUUID()}@map.test`, name: `${label} Тестовий` } });
}

async function createPers(userId: number, name: string) {
  const cls = await prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2014" } });
  const race = await prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } });
  const background = await prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2014" } });
  const pers = await prisma.pers.create({
    data: { userId, name, ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, currentHp: 10, maxHp: 10, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  });
  return pers.persId;
}

async function createMapImage() {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
  return new Blob([new Uint8Array(bytes)], { type: "image/png" });
}

async function createTableWithHeroes() {
  const gm = await createUser("gm");
  const player = await createUser("player");
  const other = await createUser("other");
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  const inviteToken = (await findGameSessionView(sessionId, gm.id))!.inviteToken!;
  for (const user of [player, other]) {
    await joinGameSessionByToken(inviteToken, user.id);
    await bindMemberPers(sessionId, user.id, await createPers(user.id, `Герой ${user.id}`));
  }
  return { gm, player, other, sessionId };
}

const findToken = async (sessionId: number, viewerId: number, tokenUserId: number) =>
  (await findGameSessionView(sessionId, viewerId))!.members.find((member) => member.userId === tokenUserId)!.token;

async function findHeroId(sessionId: number, userId: number): Promise<number> {
  return (await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, userId, heroSlot: 0 }, select: { id: true } })).id;
}

describe("мапа кімнати", () => {
  it("мапу ставить лише майстер; нова мапа прибирає стару картинку й повертає токени в ряд", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    expect(await setActiveSceneMap(sessionId, player.id, await createMapImage())).toEqual({ ok: false, error: "forbidden" });
    expect((await findGameSessionView(sessionId, player.id))!.mapImageUrl).toBeNull();

    expect(await setActiveSceneMap(sessionId, gm.id, await createMapImage())).toEqual({ ok: true, value: null });
    const firstUrl = (await findGameSessionView(sessionId, player.id))!.mapImageUrl!;
    expect(firstUrl).toMatch(new RegExp(`/games/${sessionId}/map/[0-9a-f-]+\\.webp$`));
    expect([...stored.keys()]).toHaveLength(1);
    await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), await findHeroId(sessionId, player.id), { x: 0.4, y: 0.6 });

    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    expect((await findGameSessionView(sessionId, player.id))!.mapImageUrl).not.toBe(firstUrl);
    expect([...stored.keys()]).toHaveLength(1);
    expect(await findToken(sessionId, player.id, player.id)).toBeNull();

    expect(await setActiveSceneMap(sessionId, gm.id, new Blob(["не картинка"]))).toEqual({ ok: false, error: "bad_image" });
    expect(stored.size).toBe(1);
  });

  it("гравець рухає лише свій токен, майстер — будь-який, а без мапи, персонажа чи в архіві токен стоїть", async () => {
    const { gm, player, other, sessionId } = await createTableWithHeroes();
    expect(await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), await findHeroId(sessionId, player.id), { x: 0.5, y: 0.5 })).toEqual({ ok: false, error: "no_map" });
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());

    expect(await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), await findHeroId(sessionId, player.id), { x: 0.25, y: 0.75 })).toEqual({ ok: true, value: null });
    expect(await findToken(sessionId, other.id, player.id)).toEqual({ x: 0.25, y: 0.75 });
    expect(await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), await findHeroId(sessionId, other.id), { x: 0.1, y: 0.1 })).toEqual({ ok: false, error: "forbidden" });
    expect(await moveGameToken(sessionId, gm.id, await findViewedScene(sessionId, gm.id), await findHeroId(sessionId, other.id), { x: 0.9, y: 0.1 })).toEqual({ ok: true, value: null });
    expect(await findToken(sessionId, other.id, other.id)).toEqual({ x: 0.9, y: 0.1 });
    expect(await moveGameToken(sessionId, gm.id, await findViewedScene(sessionId, gm.id), await findHeroId(sessionId, gm.id), { x: 0.5, y: 0.5 })).toEqual({ ok: false, error: "no_map" });

    await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), await findHeroId(sessionId, player.id), null);
    expect(await findToken(sessionId, gm.id, player.id)).toBeNull();

    await bindMemberPers(sessionId, other.id, null);
    expect(await findToken(sessionId, gm.id, other.id)).toBeNull();

    const outsider = await createUser("outsider");
    expect(await moveGameToken(sessionId, outsider.id, await findViewedScene(sessionId, outsider.id), await findHeroId(sessionId, player.id), { x: 0.5, y: 0.5 })).toEqual({ ok: false, error: "not_found" });
    await setGameSessionArchived(sessionId, gm.id, true);
    expect(await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), await findHeroId(sessionId, player.id), { x: 0.5, y: 0.5 })).toEqual({ ok: false, error: "archived" });
    expect(await setActiveSceneMap(sessionId, gm.id, await createMapImage())).toEqual({ ok: false, error: "archived" });
  });

  it("групу з рамки рухає лише майстер, одним записом, на своїй сцені й лише з наявними істотами", async () => {
    const { gm, player, other, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: null });
    const sceneId = (await findViewedScene(sessionId, gm.id))!;
    const [playerHero, otherHero] = [await findHeroId(sessionId, player.id), await findHeroId(sessionId, other.id)];
    const [goblin] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    await moveGameToken(sessionId, gm.id, sceneId, otherHero, { x: 0.1, y: 0.1 });
    const moves = { heroes: [{ id: playerHero, at: { x: 0.2, y: 0.3 } }, { id: otherHero, at: null }], creatures: [{ id: goblin.id, at: { x: 0.6, y: 0.7 } }] };

    expect(await moveMapTokens(sessionId, player.id, sceneId, moves)).toEqual({ ok: false, error: "forbidden" });
    expect(await moveMapTokens(sessionId, gm.id, sceneId + 999, moves)).toEqual({ ok: false, error: "scene_changed" });
    expect(await moveMapTokens(sessionId, gm.id, sceneId, { ...moves, creatures: [{ id: goblin.id + 999, at: { x: 0, y: 0 } }] })).toEqual({ ok: false, error: "creature_gone" });
    expect(await findToken(sessionId, gm.id, player.id)).toBeNull();

    expect(await moveMapTokens(sessionId, gm.id, sceneId, moves)).toEqual({ ok: true, value: null });
    expect(await findToken(sessionId, gm.id, player.id)).toEqual({ x: 0.2, y: 0.3 });
    expect(await findToken(sessionId, gm.id, other.id)).toBeNull();
    expect(await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: goblin.id }, select: { tokenX: true, tokenY: true } })).toEqual({ tokenX: 0.6, tokenY: 0.7 });
  });

  it("у чорне поле довкола мапи токени ставить лише майстер, і гравці їх там не бачать", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 2, customName: null });
    const sceneId = (await findViewedScene(sessionId, gm.id))!;
    const heroId = await findHeroId(sessionId, player.id);
    const [goblin, wolf] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    const findStored = async (id: number) => prisma.gameMapCreature.findUniqueOrThrow({ where: { id }, select: { tokenX: true, tokenY: true } });

    await moveGameToken(sessionId, player.id, sceneId, heroId, { x: 1.3, y: 0.5 });
    expect(await findToken(sessionId, gm.id, player.id)).toEqual({ x: 1, y: 0.5 });
    await moveGameToken(sessionId, gm.id, sceneId, heroId, { x: -0.3, y: 0.2 });
    expect(await findToken(sessionId, gm.id, player.id)).toEqual({ x: -0.3, y: 0.2 });
    expect(await findToken(sessionId, player.id, player.id)).toBeNull();

    await moveMapCreature(sessionId, gm.id, goblin.id, { x: 0.4, y: 1.2 });
    expect(await findStored(goblin.id)).toEqual({ tokenX: 0.4, tokenY: 1.2 });
    await moveMapTokens(sessionId, gm.id, sceneId, { heroes: [], creatures: [{ id: wolf.id, at: { x: 0.5, y: 0.5 } }] });
    expect((await findGameSessionView(sessionId, player.id))!.creatures.map((creature) => creature.id)).toEqual([wolf.id]);

    await setMapCreatureController(sessionId, gm.id, wolf.id, heroId);
    await moveMapCreature(sessionId, player.id, wolf.id, { x: 1.4, y: -0.2 });
    expect(await findStored(wolf.id)).toEqual({ tokenX: 1, tokenY: 0 });
  });

  it("рух токена приходить іншим учасникам тим самим потоком кімнати", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    const abort = new AbortController();
    const reader = openGameSessionStream({ sessionId, userId: gm.id, afterSeq: null, abortSignal: abort.signal }).getReader();
    const decoder = new TextDecoder();
    let text = "";
    const readUntil = async (needle: string) => {
      while (!text.includes(needle)) text += decoder.decode((await reader.read()).value, { stream: true });
    };
    await readUntil("event: ready");

    await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), await findHeroId(sessionId, player.id), { x: 0.3, y: 0.7 });
    await readUntil('"token":{"x":0.3,"y":0.7}');
    abort.abort();
  });

  it("поворот і розмір: гравець — лише свого поставленого героя, майстер — істот; рух зберігає, зняття з мапи скидає", async () => {
    const { gm, player, other, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    const heroId = await findHeroId(sessionId, player.id);
    const turned = { rotation: 90, scale: 150 };
    const transformOwnHero = async (transform = turned) => transformHeroToken(sessionId, player.id, await findViewedScene(sessionId, player.id), heroId, transform);
    const findHeroTransform = async () => (await findGameSessionView(sessionId, other.id))!.members.find((member) => member.userId === player.id)!.tokenTransform;

    expect(await transformOwnHero()).toEqual({ ok: false, error: "no_map" });
    await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), heroId, { x: 0.2, y: 0.2 });
    expect(await transformOwnHero()).toEqual({ ok: true, value: null });
    expect(await transformHeroToken(sessionId, player.id, await findViewedScene(sessionId, player.id), await findHeroId(sessionId, other.id), turned)).toEqual({ ok: false, error: "forbidden" });

    await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), heroId, { x: 0.6, y: 0.4 });
    expect(await findHeroTransform()).toEqual(turned);
    await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), heroId, null);
    await moveGameToken(sessionId, player.id, await findViewedScene(sessionId, player.id), heroId, { x: 0.6, y: 0.4 });
    expect(await findHeroTransform()).toEqual({ rotation: 0, scale: 100 });

    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: null });
    const [goblin] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect(goblin.tokenTransform).toEqual({ rotation: 0, scale: 100 });
    expect(await transformMapCreature(sessionId, player.id, goblin.id, turned)).toEqual({ ok: false, error: "forbidden" });
    expect(await transformMapCreature(sessionId, gm.id, goblin.id, { rotation: 45, scale: 50 })).toEqual({ ok: true, value: null });
    await moveMapCreature(sessionId, gm.id, goblin.id, { x: 0.3, y: 0.3 });
    expect((await findGameSessionView(sessionId, player.id))!.creatures).toMatchObject([{ id: goblin.id, tokenTransform: { rotation: 45, scale: 50 } }]);
    await removeMapCreatures(sessionId, gm.id, goblin.id);
    expect(await transformMapCreature(sessionId, gm.id, goblin.id, turned)).toEqual({ ok: false, error: "creature_gone" });
  });

  it("живе перетягування бачать лише ті, кому видно токен: невидима істота до гравця не доходить", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 2, customName: null });
    const [seen, hidden] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    await moveMapCreature(sessionId, gm.id, seen.id, { x: 0.2, y: 0.2 });
    await moveMapCreature(sessionId, gm.id, hidden.id, { x: 0.4, y: 0.4 });
    await prisma.gameMapCreature.update({ where: { id: hidden.id }, data: { conditions: ["invisible"] } });
    const sceneId = (await findViewedScene(sessionId, gm.id))!;
    const abort = new AbortController();
    const reader = openGameSessionStream({ sessionId, userId: player.id, afterSeq: null, abortSignal: abort.signal }).getReader();
    const decoder = new TextDecoder();
    let text = "";
    const readUntil = async (needle: string) => {
      while (!text.includes(needle)) text += decoder.decode((await reader.read()).value, { stream: true });
    };
    await readUntil("event: ready");

    await signalTokenDrag(sessionId, gm.id, sceneId, [{ key: `creature-${hidden.id}`, x: 0.5, y: 0.5 }]);
    await signalTokenDrag(sessionId, gm.id, sceneId, [{ key: `creature-${hidden.id}`, x: 0.6, y: 0.6 }, { key: `creature-${seen.id}`, x: 0.25, y: 0.3 }]);
    await readUntil("event: drag");
    await readUntil("\n\n");
    expect(text.slice(text.indexOf("event: drag"))).toContain(`data: [{"key":"creature-${seen.id}","x":0.25,"y":0.3}]`);
    expect(text).not.toContain(`creature-${hidden.id}`);

    await moveMapCreature(sessionId, gm.id, seen.id, { x: 0.25, y: 0.3 });
    await readUntil('"token":{"x":0.25,"y":0.3}');
    abort.abort();
  });

  it("лінійку бачать інші на тій самій сцені; власник своєї не отримує, а порожня прибирає її", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    const sceneId = (await findViewedScene(sessionId, gm.id))!;
    const abort = new AbortController();
    const reader = openGameSessionStream({ sessionId, userId: player.id, afterSeq: null, abortSignal: abort.signal }).getReader();
    const decoder = new TextDecoder();
    let text = "";
    const readUntil = async (needle: string) => {
      while (!text.includes(needle)) text += decoder.decode((await reader.read()).value, { stream: true });
    };
    await readUntil("event: ready");
    const ruler = { points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.5 }], isSnapped: false };

    await signalMapRuler(sessionId, player.id, sceneId, ruler);
    await signalMapRuler(sessionId, gm.id, sceneId + 1, ruler);
    await signalMapRuler(sessionId, gm.id, sceneId, ruler);
    await signalMapRuler(sessionId, gm.id, sceneId, null);
    await readUntil('"ruler":null');
    const sent = text.split("\n").filter((line) => line.includes('"ruler"')).map((line) => JSON.parse(line.slice("data: ".length)));
    expect(sent).toEqual([{ userId: gm.id, ruler }, { userId: gm.id, ruler: null }]);
    abort.abort();
  });

  it("істот кличе лише майстер на мапу; номери беруть найменші вільні, а гравці бачать лише поставлених", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    const goblins = { creatureKey: "goblin", ruleset: "RULES_2014" as const, count: 2, customName: null };
    expect(await addMapCreatures(sessionId, gm.id, goblins)).toEqual({ ok: false, error: "no_map" });
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    expect(await addMapCreatures(sessionId, player.id, goblins)).toEqual({ ok: false, error: "forbidden" });
    expect(await addMapCreatures(sessionId, gm.id, { ...goblins, creatureKey: "no-such-beast" })).toEqual({ ok: false, error: "bad_creature" });

    expect(await addMapCreatures(sessionId, gm.id, { ...goblins, count: 3 })).toEqual({ ok: true, value: { name: "Гоблін" } });
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin-boss", ruleset: "RULES_2014", count: 1, customName: null });
    const [first, second] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect((await findGameSessionView(sessionId, gm.id))!.creatures.map((creature) => creature.label)).toEqual(["Гоблін 1", "Гоблін 2", "Гоблін 3", "Гоблін-ватажок"]);
    await removeMapCreatures(sessionId, gm.id, second.id);
    await addMapCreatures(sessionId, gm.id, { ...goblins, count: 1 });
    expect((await findGameSessionView(sessionId, gm.id))!.creatures.map((creature) => creature.badge)).toEqual([1, 3, null, 2]);

    expect((await findGameSessionView(sessionId, player.id))!.creatures).toEqual([]);
    expect(await moveMapCreature(sessionId, player.id, first.id, { x: 0.3, y: 0.4 })).toEqual({ ok: false, error: "forbidden" });
    expect(await moveMapCreature(sessionId, gm.id, first.id, { x: 0.3, y: 0.4 })).toEqual({ ok: true, value: null });
    expect((await findGameSessionView(sessionId, player.id))!.creatures).toMatchObject([{ id: first.id, label: "Гоблін 1", token: { x: 0.3, y: 0.4 } }]);
    expect(await removeMapCreatures(sessionId, player.id, first.id)).toEqual({ ok: false, error: "forbidden" });
    expect(await moveMapCreature(sessionId, gm.id, second.id, { x: 0.1, y: 0.1 })).toEqual({ ok: false, error: "creature_gone" });
  });

  it("копія істоти (Ctrl+V): лише майстер, вигляд оригіналу, свій номер і хіти, зсунута від оригіналу, без станів", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: "Варта" });
    const [original] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    await moveMapCreature(sessionId, gm.id, original.id, { x: 0.5, y: 0.2 });
    await transformMapCreature(sessionId, gm.id, original.id, { rotation: 90, scale: 150 });
    const { gameSceneId: sceneId } = await prisma.gameMapCreature.update({ where: { id: original.id }, data: { conditions: ["prone"], hpCurrent: 1, isNameHidden: true, borderColor: "green" } });

    expect(await duplicateMapCreature(sessionId, player.id, original.id, 1, sceneId!)).toEqual({ ok: false, error: "forbidden" });
    const copied = await duplicateMapCreature(sessionId, gm.id, original.id, 2, sceneId!);
    if (!copied.ok) throw new Error(copied.error);
    const copy = await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: copied.value.id } });
    expect(copy).toMatchObject({ customName: "Варта", borderColor: "green", number: 2, tokenRotation: 90, tokenScalePercent: 150, isNameHidden: true, conditions: [], tokenX: 0.56, tokenY: 0.26 });
    expect(copy.hpCurrent).toBe(copy.hpMax);
    const pasted = await duplicateMapCreature(sessionId, gm.id, original.id, 3, sceneId!, { x: 0.1, y: 0.8 });
    if (!pasted.ok) throw new Error(pasted.error);
    expect(await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: pasted.value.id } })).toMatchObject({ tokenX: 0.1, tokenY: 0.8 });
    expect(await duplicateMapCreature(sessionId, gm.id, 999_999, 1, sceneId!)).toEqual({ ok: false, error: "creature_gone" });
  });

  it("сталу групу істот бачить лише майстер, а копія істоти в групу оригіналу не потрапляє", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 2, customName: null });
    const sceneId = (await findViewedScene(sessionId, gm.id))!;
    const [first, second] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    await moveMapTokens(sessionId, gm.id, sceneId, { heroes: [], creatures: [{ id: first.id, at: { x: 0.2, y: 0.2 } }, { id: second.id, at: { x: 0.3, y: 0.2 } }] });

    expect(await setMapGroup(sessionId, gm.id, sceneId, { objects: [], drawings: [], creatures: [first.id, second.id] }, true)).toEqual({ ok: true, value: null });
    expect((await findGameSessionView(sessionId, gm.id))!.mapGroups).toEqual([[`creature-${first.id}`, `creature-${second.id}`]]);
    expect((await findGameSessionView(sessionId, player.id))!.mapGroups).toEqual([]);

    const copied = await duplicateMapCreature(sessionId, gm.id, first.id, 1, sceneId);
    if (!copied.ok) throw new Error(copied.error);
    expect(await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: copied.value.id }, select: { groupKey: true } })).toEqual({ groupKey: null });
    expect((await findGameSessionView(sessionId, gm.id))!.mapGroups).toEqual([[`creature-${first.id}`, `creature-${second.id}`]]);
  });

  it("НІП переходить на іншу карту: копія на ній, з тими самими хітами, станами й номером", async () => {
    const { gm, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 3, customName: null });
    const third = await prisma.gameMapCreature.findFirstOrThrow({ where: { gameSessionId: sessionId, number: 3 } });
    const original = await prisma.gameMapCreature.update({ where: { id: third.id }, data: { conditions: ["prone"], exhaustionLevel: 2, hpCurrent: 1, floor: 1 } });
    const tavern = await createGameScene(sessionId, gm.id, "Таверна", { kind: "upload", file: await createMapImage() });
    const empty = await createGameScene(sessionId, gm.id, "Без мапи", { kind: "none" });
    if (!tavern.ok || !empty.ok) throw new Error("scene");

    const walked = await duplicateMapCreature(sessionId, gm.id, original.id, 1, tavern.value.id);
    if (!walked.ok) throw new Error(walked.error);
    const copy = await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: walked.value.id } });
    expect(copy).toMatchObject({ gameSceneId: tavern.value.id, number: 3, hpCurrent: 1, hpMax: original.hpMax, conditions: ["prone"], exhaustionLevel: 2, floor: null });
    const second = await duplicateMapCreature(sessionId, gm.id, original.id, 2, tavern.value.id);
    expect(second.ok && (await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: second.value.id } })).number).toBe(1);
    expect(await duplicateMapCreature(sessionId, gm.id, original.id, 1, empty.value.id)).toEqual({ ok: false, error: "no_map" });
    expect(await prisma.gameMapCreature.count({ where: { gameSceneId: original.gameSceneId } })).toBe(3);
  });

  it("на сцені не більше ліміту істот; «прибрати всіх» очищує сцену, а нова мапа знімає істот з мапи", async () => {
    const { gm, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    const goblins = { creatureKey: "goblin", ruleset: "RULES_2014" as const, count: 10, customName: null };
    for (let batch = 0; batch < MAP_CREATURE_LIMITS.perScene / goblins.count; batch++) await addMapCreatures(sessionId, gm.id, goblins);
    expect(await addMapCreatures(sessionId, gm.id, { ...goblins, count: 1 })).toEqual({ ok: false, error: "creature_limit" });
    expect(await removeMapCreatures(sessionId, gm.id, null)).toEqual({ ok: true, value: null });
    expect((await findGameSessionView(sessionId, gm.id))!.creatures).toEqual([]);

    await addMapCreatures(sessionId, gm.id, { ...goblins, count: 2 });
    await moveMapCreature(sessionId, gm.id, (await findGameSessionView(sessionId, gm.id))!.creatures[0].id, { x: 0.5, y: 0.5 });
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    expect((await findGameSessionView(sessionId, gm.id))!.creatures.map((creature) => creature.token)).toEqual([null, null]);
  });

  it("гравці не отримують статблок жодної істоти, лише назву; розмір і показ імен змінює лише майстер", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    const shadows = { creatureKey: "goblin", ruleset: "RULES_2014" as const, count: 2, customName: "Тінь" };
    expect(await addMapCreatures(sessionId, gm.id, shadows)).toEqual({ ok: true, value: { name: "Тінь" } });
    await addMapCreatures(sessionId, gm.id, { ...shadows, count: 1, customName: null });
    const gmCreatures = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect(gmCreatures.map((creature) => [creature.label, creature.statblockName])).toEqual([["Тінь 1", "Гоблін"], ["Тінь 2", "Гоблін"], ["Гоблін", null]]);

    for (const creature of gmCreatures) await moveMapCreature(sessionId, gm.id, creature.id, { x: 0.5, y: 0.5 });
    const [hidden, , plain] = (await findGameSessionView(sessionId, player.id))!.creatures;
    expect(hidden).toMatchObject({ label: "Тінь 1", creatureKey: null, statblockName: null, imageUrl: "/images/creatures/2014/goblin.webp" });
    expect(plain).toMatchObject({ label: "Гоблін", creatureKey: null });

    expect(await setMapCreatureSize(sessionId, player.id, hidden.id, "huge")).toEqual({ ok: false, error: "forbidden" });
    expect(await setMapCreatureSize(sessionId, gm.id, hidden.id, "huge")).toEqual({ ok: true, value: null });
    expect(await setCreatureNameMode(sessionId, player.id, "full")).toEqual({ ok: false, error: "forbidden" });
    expect(await setCreatureNameMode(sessionId, gm.id, "full")).toEqual({ ok: true, value: null });
    const seenByPlayer = (await findGameSessionView(sessionId, player.id))!;
    expect([seenByPlayer.creatureNameMode, seenByPlayer.creatures[0].tokenSize, seenByPlayer.creatures[2].tokenSize]).toEqual(["full", "huge", "small"]);

    expect(await renameMapCreature(sessionId, player.id, hidden.id, null)).toEqual({ ok: false, error: "forbidden" });
    expect(await renameMapCreature(sessionId, gm.id, hidden.id, null)).toEqual({ ok: true, value: null });
    expect(await renameMapCreature(sessionId, gm.id, plain.id, "Тінь")).toEqual({ ok: true, value: null });
    const renamed = (await findGameSessionView(sessionId, player.id))!.creatures;
    expect(renamed.map((creature) => [creature.label, creature.creatureKey])).toEqual([["Гоблін", null], ["Тінь 2", null], ["Тінь 1", null]]);
    expect(await renameMapCreature(sessionId, gm.id, 999_999, null)).toEqual({ ok: false, error: "creature_gone" });
  });

  it("кожна копія кидає свої хіти; майстер бачить числа, гравці — лише чи повалена істота", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 10, customName: null });
    const stored = await prisma.gameMapCreature.findMany({ where: { gameSessionId: sessionId }, select: { hpMax: true, hpCurrent: true } });
    expect(stored).toHaveLength(10);
    for (const { hpMax, hpCurrent } of stored) {
      expect(hpMax).toBeGreaterThanOrEqual(2);
      expect(hpMax).toBeLessThanOrEqual(12);
      expect(hpCurrent).toBe(hpMax);
    }

    const [target] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    await moveMapCreature(sessionId, gm.id, target.id, { x: 0.5, y: 0.5 });
    const { max } = target.hitPoints!;
    expect(await changeMapCreatureHitPoints(sessionId, gm.id, target.id, { kind: "damage", amount: 1 })).toEqual({ ok: true, value: null });

    const seenByPlayer = (await findGameSessionView(sessionId, player.id))!;
    expect(seenByPlayer.creatures).toMatchObject([{ id: target.id, hitPoints: null, isDown: false }]);
    expect(JSON.stringify(seenByPlayer)).not.toMatch(/hpMax|hpCurrent|"current"/);

    await changeMapCreatureHitPoints(sessionId, gm.id, target.id, { kind: "damage", amount: 500 });
    expect((await findGameSessionView(sessionId, player.id))!.creatures[0]).toMatchObject({ hitPoints: null, isDown: true });
    expect((await findGameSessionView(sessionId, gm.id))!.creatures[0].hitPoints).toEqual({ current: 0, max });
  });

  it("власна хоумбрю-істота стає на стіл зі своєю назвою й хітами", async () => {
    const { gm, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    const goblin = getAllCreatures("RULES_2014").find((creature) => creature.nameEng === "Goblin")!;
    const entry = await prisma.homebrewEntry.create({ data: { kind: "CREATURE", authorUserId: gm.id, ruleset: "RULES_2014", name: "Болотний гоблін" } });
    await prisma.homebrewCreature.create({
      data: { homebrewEntryId: entry.homebrewEntryId, engName: "Bog goblin", size: goblin.size, type: goblin.type, challenge: goblin.challenge, statBlock: { ...goblin, name: "Болотний гоблін", hp: "20 (3к8 + 7)" } },
    });

    const creatureKey = buildHomebrewEntryKey(entry.homebrewEntryId);
    expect(await addMapCreatures(sessionId, gm.id, { creatureKey, ruleset: "RULES_2014", count: 1, customName: null })).toEqual({ ok: true, value: { name: "Болотний гоблін" } });

    const [placed] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect(placed).toMatchObject({ label: "Болотний гоблін", creatureKey });
    expect(placed.hitPoints!.max).toBeGreaterThanOrEqual(10);
    expect(placed.hitPoints!.max).toBeLessThanOrEqual(31);
    expect(await changeMapCreatureHitPoints(sessionId, gm.id, placed.id, { kind: "damage", amount: 3 })).toEqual({ ok: true, value: null });
    expect((await findGameSessionView(sessionId, gm.id))!.creatures[0].hitPoints).toEqual({ current: placed.hitPoints!.max - 3, max: placed.hitPoints!.max });
  });

  it("хіти міняє лише майстер: шкода не нижче нуля, лікування не вище максимуму, новий максимум підрізає поточні", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: null });
    const [creature] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    const readHitPoints = async () => (await findGameSessionView(sessionId, gm.id))!.creatures[0].hitPoints;

    expect(await changeMapCreatureHitPoints(sessionId, player.id, creature.id, { kind: "damage", amount: 1 })).toEqual({ ok: false, error: "forbidden" });
    expect(await changeMapCreatureHitPoints(sessionId, gm.id, creature.id + 999, { kind: "damage", amount: 1 })).toEqual({ ok: false, error: "creature_gone" });

    await changeMapCreatureHitPoints(sessionId, gm.id, creature.id, { kind: "set_max", amount: 20 });
    expect((await readHitPoints())!.max).toBe(20);
    await changeMapCreatureHitPoints(sessionId, gm.id, creature.id, { kind: "heal", amount: 100 });
    expect(await readHitPoints()).toEqual({ current: 20, max: 20 });
    await changeMapCreatureHitPoints(sessionId, gm.id, creature.id, { kind: "damage", amount: 8 });
    expect(await readHitPoints()).toEqual({ current: 12, max: 20 });
    await changeMapCreatureHitPoints(sessionId, gm.id, creature.id, { kind: "set_max", amount: 5 });
    expect(await readHitPoints()).toEqual({ current: 5, max: 5 });
    await changeMapCreatureHitPoints(sessionId, gm.id, creature.id, { kind: "damage", amount: 9 });
    expect(await readHitPoints()).toEqual({ current: 0, max: 5 });
  });

  it("стара істота без збережених хітів бере середнє зі статблоку; без числа в статблоці хіти спершу задають", async () => {
    const { gm, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: null });
    await prisma.gameMapCreature.updateMany({ where: { gameSessionId: sessionId }, data: { hpMax: null, hpCurrent: null } });
    const [legacy] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect(legacy).toMatchObject({ hitPoints: { current: 7, max: 7 }, isDown: false });
    await changeMapCreatureHitPoints(sessionId, gm.id, legacy.id, { kind: "damage", amount: 3 });
    expect((await findGameSessionView(sessionId, gm.id))!.creatures[0].hitPoints).toEqual({ current: 4, max: 7 });

    const { gameSceneId } = await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: legacy.id }, select: { gameSceneId: true } });
    const unknown = await prisma.gameMapCreature.create({ data: { gameSessionId: sessionId, gameSceneId, creatureKey: "no-such-beast", ruleset: "RULES_2014", number: 1 } });
    expect(await changeMapCreatureHitPoints(sessionId, gm.id, unknown.id, { kind: "damage", amount: 1 })).toEqual({ ok: false, error: "no_hit_points" });
    expect(await changeMapCreatureHitPoints(sessionId, gm.id, unknown.id, { kind: "set_max", amount: 9 })).toEqual({ ok: true, value: null });
  });

  it("вибір вигляду: усі такі істоти кімнати, лише майстер, нові успадковують", async () => {
    const { gm, player, sessionId } = await createTableWithHeroes();
    await setActiveSceneMap(sessionId, gm.id, await createMapImage());
    expect(await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 2, customName: null })).toMatchObject({ ok: true });
    expect(await addMapCreatures(sessionId, gm.id, { creatureKey: "wolf", ruleset: "RULES_2014", count: 1, customName: null })).toMatchObject({ ok: true });
    const findRows = () => prisma.gameMapCreature.findMany({ where: { gameSessionId: sessionId }, orderBy: { id: "asc" }, select: { id: true, creatureKey: true, isCutout: true } });
    const [goblin] = await findRows();
    expect((await findRows()).map((row) => row.isCutout)).toEqual([false, false, false]);

    expect(await setMapCreatureCutout(sessionId, player.id, goblin.id, true)).toEqual({ ok: false, error: "forbidden" });
    expect((await findRows()).some((row) => row.isCutout)).toBe(false);

    expect(await setMapCreatureCutout(sessionId, gm.id, goblin.id, true)).toEqual({ ok: true, value: null });
    expect((await findRows()).map((row) => [row.creatureKey, row.isCutout])).toEqual([["goblin", true], ["goblin", true], ["wolf", false]]);

    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: null });
    expect((await findRows()).at(-1)).toMatchObject({ creatureKey: "goblin", isCutout: true });

    expect(await setMapCreatureCutout(sessionId, gm.id, goblin.id, false)).toEqual({ ok: true, value: null });
    expect((await findRows()).some((row) => row.isCutout)).toBe(false);
    expect(await setMapCreatureCutout(sessionId, gm.id, 999999, true)).toEqual({ ok: false, error: "creature_gone" });
  });
});
