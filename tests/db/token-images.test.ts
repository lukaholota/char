import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { MAP_CREATURE_LIMITS } from "@/rules/game-map-creatures";
import { addMapCreatures, duplicateMapCreature, renameMapCreature } from "@/server/db/game-map-creatures";
import { createGameScene, openGameScene } from "@/server/db/game-scenes";
import { bindMemberPers, createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { addTokenImage, deleteTokenImage, findTokenImageKeys, setCreatureTokenImages, setHeroTokenImages, setMapCreatureImage } from "@/server/db/token-images";
import { disconnectDatabase, resetUserData } from "../user-data";
import { setActiveSceneMap } from "./game-scene-setup";

const stored = vi.hoisted(() => new Map<string, Uint8Array>());

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({
  isMediaStoreConfigured: () => true,
  putMediaObject: async (key: string, bytes: Uint8Array) => void stored.set(key, bytes),
  deleteMediaObject: async (key: string) => void stored.delete(key),
}));

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  stored.clear();
  await resetUserData();
});
afterAll(disconnectDatabase);

const countTokenFiles = () => [...stored.keys()].filter((key) => key.includes("token-images/")).length;
const createUser = (label: string) => prisma.user.create({ data: { email: `${label}-${randomUUID()}@token.test`, name: label } });

async function createImageBlob() {
  const bytes = await sharp({ create: { width: 600, height: 600, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 0 } } }).png().toBuffer();
  return new Blob([new Uint8Array(bytes)], { type: "image/png" });
}

async function uploadImage(userId: number) {
  const result = await addTokenImage(userId, await createImageBlob());
  if ("error" in result) throw new Error(result.error);
  return result.key;
}

async function createRoomWithCreatures() {
  const gm = await createUser("gm");
  const created = await createGameSession(gm.id, "Лігво");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await setActiveSceneMap(sessionId, gm.id, await createImageBlob());
  await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 2, customName: null });
  await addMapCreatures(sessionId, gm.id, { creatureKey: "wolf", ruleset: "RULES_2014", count: 1, customName: null });
  const creatures = await prisma.gameMapCreature.findMany({ where: { gameSessionId: sessionId }, orderBy: { id: "asc" } });
  return { gm, sessionId, goblinId: creatures[0].id };
}

const findImageKeys = async (sessionId: number) =>
  (await prisma.gameMapCreature.findMany({ where: { gameSessionId: sessionId }, orderBy: { id: "asc" }, select: { creatureKey: true, customImageKey: true } })).map((row) => [row.creatureKey, row.customImageKey]);

describe("власні зображення істот на мапі", () => {
  it("зображення зберігається в бібліотеці, ставиться всім таким істотам, а статблок лишається", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const imageKey = await uploadImage(gm.id);
    expect(await findTokenImageKeys(gm.id)).toEqual([imageKey]);

    expect(await setMapCreatureImage(sessionId, gm.id, goblinId, imageKey)).toEqual({ ok: true, value: null });

    expect(await findImageKeys(sessionId)).toEqual([["goblin", imageKey], ["goblin", imageKey], ["wolf", null]]);
    const [goblin] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect(goblin).toMatchObject({ creatureKey: "goblin", customImageKey: imageKey, isRoundImage: false });
    expect(goblin.imageUrl).toContain(imageKey);
    expect(countTokenFiles()).toBe(2);
  });

  it("те саме зображення з бібліотеки не завантажується вдруге: нові файли не зʼявляються", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const imageKey = await uploadImage(gm.id);
    const wolf = await prisma.gameMapCreature.findFirstOrThrow({ where: { gameSessionId: sessionId, creatureKey: "wolf" } });
    await setMapCreatureImage(sessionId, gm.id, goblinId, imageKey);
    await setMapCreatureImage(sessionId, gm.id, wolf.id, imageKey);
    expect(countTokenFiles()).toBe(2);
    expect(await findTokenImageKeys(gm.id)).toHaveLength(1);
  });

  it("нова істота того ж виду отримує замінене зображення, навіть на іншій сцені", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const imageKey = await uploadImage(gm.id);
    await setMapCreatureImage(sessionId, gm.id, goblinId, imageKey);
    const scene = await createGameScene(sessionId, gm.id, "Друга", { kind: "upload", file: await createImageBlob() });
    if (!scene.ok) throw new Error(scene.error);
    await openGameScene(sessionId, gm.id, scene.value.id);

    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: null });

    expect((await findImageKeys(sessionId)).at(-1)).toEqual(["goblin", imageKey]);
  });

  it("істота з власним імʼям має свій вигляд: заміна не чіпає безіменних і інакше названих того ж виду", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 2, customName: "Вартовий" });
    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: "Ватажок" });
    const guard = await prisma.gameMapCreature.findFirstOrThrow({ where: { gameSessionId: sessionId, customName: "Вартовий" } });
    const [guardImage, gruntImage] = [await uploadImage(gm.id), await uploadImage(gm.id)];

    await setMapCreatureImage(sessionId, gm.id, guard.id, guardImage);
    await setMapCreatureImage(sessionId, gm.id, goblinId, gruntImage);

    expect(await findImageKeys(sessionId)).toEqual([["goblin", gruntImage], ["goblin", gruntImage], ["wolf", null], ["goblin", guardImage], ["goblin", guardImage], ["goblin", null]]);
  });

  it("власний портрет ставиться одразу при додаванні; чужий — відмова без жодного рядка", async () => {
    const { gm, sessionId } = await createRoomWithCreatures();
    const stranger = await createUser("stranger");
    const [ownImage, strangerImage] = [await uploadImage(gm.id), await uploadImage(stranger.id)];
    const npc = { creatureKey: "commoner", ruleset: "RULES_2014" as const, count: 1, customName: "Корчмар" };

    expect(await addMapCreatures(sessionId, gm.id, { ...npc, imageKey: strangerImage })).toEqual({ ok: false, error: "token_image_gone" });
    expect(await addMapCreatures(sessionId, gm.id, { ...npc, imageKey: ownImage })).toEqual({ ok: true, value: { name: "Корчмар" } });

    expect((await findImageKeys(sessionId)).slice(3)).toEqual([["commoner", ownImage]]);
  });

  it("чужого зображення не поставити, а гравець не може замінювати зовсім", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const stranger = await createUser("stranger");
    const strangerKey = await uploadImage(stranger.id);
    const ownKey = await uploadImage(gm.id);

    expect(await setMapCreatureImage(sessionId, gm.id, goblinId, strangerKey)).toEqual({ ok: false, error: "token_image_gone" });
    expect((await setMapCreatureImage(sessionId, stranger.id, goblinId, ownKey)).ok).toBe(false);
    expect((await findImageKeys(sessionId)).every(([, key]) => key === null)).toBe(true);
  });

  it("«Повернути стандартне» знімає заміну, а файл лишається в бібліотеці", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const imageKey = await uploadImage(gm.id);
    await setMapCreatureImage(sessionId, gm.id, goblinId, imageKey);

    await setMapCreatureImage(sessionId, gm.id, goblinId, null);

    expect((await findImageKeys(sessionId)).every(([, key]) => key === null)).toBe(true);
    expect(await findTokenImageKeys(gm.id)).toEqual([imageKey]);
    expect(countTokenFiles()).toBe(2);
  });

  it("видалення зображення повертає істотам стандартне й прибирає файли; чуже видалити не можна", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const imageKey = await uploadImage(gm.id);
    await setMapCreatureImage(sessionId, gm.id, goblinId, imageKey);
    const stranger = await createUser("stranger");

    await deleteTokenImage(stranger.id, imageKey);
    expect(await findTokenImageKeys(gm.id)).toEqual([imageKey]);
    expect(countTokenFiles()).toBe(2);

    expect(await deleteTokenImage(gm.id, imageKey)).toEqual({ ok: true, value: null });
    expect(await findTokenImageKeys(gm.id)).toEqual([]);
    expect(countTokenFiles()).toBe(0);
    const [goblin] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect(goblin.customImageKey).toBeNull();
    expect(goblin.imageUrl).not.toContain(imageKey);
  });

  it("повна бібліотека й поганий файл не лишають ні рядка, ні файла", async () => {
    const gm = await createUser("gm");
    await prisma.userTokenImage.createMany({ data: Array.from({ length: MAP_CREATURE_LIMITS.imagesPerUser }, (_, index) => ({ userId: gm.id, imageKey: `token-images/${gm.id}/${index}` })) });
    expect(await addTokenImage(gm.id, await createImageBlob())).toEqual({ error: expect.stringContaining("видаліть непотрібне") });
    expect(countTokenFiles()).toBe(0);

    const other = await createUser("other");
    expect(await addTokenImage(other.id, new Blob(["не картинка"], { type: "image/png" }))).toHaveProperty("error");
    expect(await findTokenImageKeys(other.id)).toEqual([]);
  });
});

async function createPers(userId: number) {
  const [cls, race, background] = await Promise.all([
    prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2014" } }),
    prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } }),
    prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2014" } }),
  ]);
  const pers = await prisma.pers.create({
    data: { userId, name: "Герой", ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, currentHp: 10, maxHp: 10, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  });
  return pers.persId;
}

async function addPlayerWithHero(sessionId: number, label: string) {
  const player = await createUser(label);
  const { inviteToken } = await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId }, select: { inviteToken: true } });
  await joinGameSessionByToken(inviteToken, player.id);
  await bindMemberPers(sessionId, player.id, await createPers(player.id));
  const { id: heroId } = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, userId: player.id }, select: { id: true } });
  return { player, heroId };
}

const findWornByGoblins = async (sessionId: number) => (await findImageKeys(sessionId)).flatMap(([creature, key]) => (creature === "goblin" ? [key] : []));
const noImages = { map: [], portrait: null, lying: null, fallen: null };

describe("набір токенів істоти", () => {
  it("однакові істоти дістають різні токени: наявні, додані потім і копія; портрет — окремо", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const [first, second, third, portrait, fallen] = await Promise.all([1, 2, 3, 4, 5].map(() => uploadImage(gm.id)));
    const images = { map: [first, second, third], portrait, lying: null, fallen };

    expect(await setCreatureTokenImages(sessionId, gm.id, goblinId, images)).toEqual({ ok: true, value: null });
    expect(new Set(await findWornByGoblins(sessionId)).size).toBe(2);

    await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: null });
    expect(new Set(await findWornByGoblins(sessionId))).toEqual(new Set([first, second, third]));

    const sceneId = (await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: goblinId } })).gameSceneId!;
    const copy = await duplicateMapCreature(sessionId, gm.id, goblinId, 1, sceneId);
    expect(copy.ok).toBe(true);
    expect(await findWornByGoblins(sessionId)).toHaveLength(4);
    expect([first, second, third]).toContain((await findWornByGoblins(sessionId)).at(-1));

    const [goblin] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect(goblin.imageUrl).toContain(portrait);
    expect(goblin.tokenArt).toMatchObject({ url: expect.stringContaining(goblin.customImageKey!), fallenUrl: expect.stringContaining(fallen), lyingUrl: null });
    expect(goblin.tokenImages).toEqual(images);

    await renameMapCreature(sessionId, gm.id, goblinId, "Ватажок");
    const [renamed] = (await findGameSessionView(sessionId, gm.id))!.creatures;
    expect(renamed.tokenImages).toEqual(images);
  });

  it("обраний токен ставиться саме цій істоті, а збереження портрета не роздає токени наново", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const [first, second] = [await uploadImage(gm.id), await uploadImage(gm.id)];
    await setCreatureTokenImages(sessionId, gm.id, goblinId, { ...noImages, map: [first, second] });

    await setCreatureTokenImages(sessionId, gm.id, goblinId, { ...noImages, map: [first, second] }, second);
    await setCreatureTokenImages(sessionId, gm.id, goblinId, { ...noImages, map: [first, second], portrait: first });

    expect((await findWornByGoblins(sessionId))[0]).toBe(second);
  });

  it("порожній набір повертає стандартний вигляд; видалення картинки прибирає її з набору й роздає іншу", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const [first, second] = [await uploadImage(gm.id), await uploadImage(gm.id)];
    await setCreatureTokenImages(sessionId, gm.id, goblinId, { ...noImages, map: [first, second], portrait: first });

    await deleteTokenImage(gm.id, first);
    expect(await findWornByGoblins(sessionId)).toEqual([second, second]);
    expect((await prisma.gameCreatureTokenImages.findFirstOrThrow({ where: { gameSessionId: sessionId } })).images).toEqual({ ...noImages, map: [second] });

    await setCreatureTokenImages(sessionId, gm.id, goblinId, noImages);
    expect(await findWornByGoblins(sessionId)).toEqual([null, null]);
    expect(await prisma.gameCreatureTokenImages.count({ where: { gameSessionId: sessionId } })).toBe(0);
  });

  it("гравець і чуже зображення — відмова; гравцям не видно ключів набору", async () => {
    const { gm, sessionId, goblinId } = await createRoomWithCreatures();
    const { player } = await addPlayerWithHero(sessionId, "player");
    const [own, foreign] = [await uploadImage(gm.id), await uploadImage(player.id)];

    expect(await setCreatureTokenImages(sessionId, player.id, goblinId, { ...noImages, map: [foreign] })).toEqual({ ok: false, error: "forbidden" });
    expect(await setCreatureTokenImages(sessionId, gm.id, goblinId, { ...noImages, map: [own], lying: foreign })).toEqual({ ok: false, error: "token_image_gone" });

    await setCreatureTokenImages(sessionId, gm.id, goblinId, { ...noImages, portrait: own });
    await prisma.gameMapCreature.updateMany({ where: { gameSessionId: sessionId }, data: { tokenX: 0.5, tokenY: 0.5 } });
    const [seen] = (await findGameSessionView(sessionId, player.id))!.creatures;
    expect(seen.imageUrl).toContain(own);
    expect(seen.tokenImages).toBeUndefined();
  });
});

describe("набір токенів героя", () => {
  it("свій герой — гравцю, будь-який — майстру; на мапі перший токен, портрет — обраний", async () => {
    const { gm, sessionId } = await createRoomWithCreatures();
    const owner = await addPlayerWithHero(sessionId, "owner");
    const other = await addPlayerWithHero(sessionId, "other");
    const [token, portrait, lying] = [await uploadImage(owner.player.id), await uploadImage(owner.player.id), await uploadImage(owner.player.id)];
    const images = { map: [token], portrait, lying, fallen: null };

    expect(await setHeroTokenImages(sessionId, other.player.id, owner.heroId, noImages)).toEqual({ ok: false, error: "forbidden" });
    expect(await setHeroTokenImages(sessionId, other.player.id, other.heroId, images)).toEqual({ ok: false, error: "token_image_gone" });
    expect(await setHeroTokenImages(sessionId, owner.player.id, owner.heroId, images)).toEqual({ ok: true, value: null });
    expect(await setHeroTokenImages(sessionId, gm.id, owner.heroId, { ...images, fallen: await uploadImage(gm.id) })).toEqual({ ok: true, value: null });

    const findHero = async (viewerId: number) => (await findGameSessionView(sessionId, viewerId))!.members.find((member) => member.heroId === owner.heroId)!;
    const seen = await findHero(other.player.id);
    expect(seen.avatarUrl).toContain(portrait);
    expect(seen.tokenArt).toMatchObject({ url: expect.stringContaining(token), lyingUrl: expect.stringContaining(lying) });
    expect(seen.tokenImages).toBeUndefined();
    expect((await findHero(owner.player.id)).tokenImages?.portrait).toBe(portrait);

    await deleteTokenImage(owner.player.id, portrait);
    expect((await findHero(owner.player.id)).tokenImages?.portrait).toBeNull();

    await bindMemberPers(sessionId, owner.player.id, await createPers(owner.player.id));
    expect((await findHero(owner.player.id)).tokenArt).toBeUndefined();
  });
});
