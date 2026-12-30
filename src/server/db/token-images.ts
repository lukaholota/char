import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MAP_CREATURE_LIMITS, type MapCreatureRuleset } from "@/rules/game-map-creatures";
import { dropTokenImage, listTokenImageKeys, NO_TOKEN_IMAGES, parseTokenImages, redealMapTokens, type TokenImages } from "@/rules/token-images";
import { findActiveGmSession, findMembership, signalGameSession, type GameSessionResult } from "@/server/db/game-sessions";
import { signalCreatureWorlds } from "@/server/db/world-wearers";
import { deleteStoredImage, storeObjectImage, storeObjectVideo, storeSquareImage, type StoredImageResult } from "@/server/media/image-upload";

export async function findTokenImageKeys(userId: number): Promise<string[]> {
  const images = await prisma.userTokenImage.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { imageKey: true } });
  return images.map((image) => image.imageKey);
}

export async function addTokenImage(userId: number, file: unknown): Promise<StoredImageResult> {
  return addImage(userId, file, null, storeSquareImage);
}

export async function addImageToLibrary(userId: number, file: unknown, folderId: number | null, isCropped: boolean, videoStill: unknown = null): Promise<StoredImageResult> {
  if (folderId !== null && !(await prisma.userImageFolder.findFirst({ where: { id: folderId, userId }, select: { id: true } }))) return { error: "Папку не знайдено" };
  const storeVideo = (video: unknown, keyPrefix: string) => storeObjectVideo(video, videoStill, keyPrefix);
  return addImage(userId, file, folderId, videoStill !== null ? storeVideo : isCropped ? storeSquareImage : storeObjectImage);
}

async function addImage(userId: number, file: unknown, folderId: number | null, store: typeof storeSquareImage): Promise<StoredImageResult> {
  const imageCount = await prisma.userTokenImage.count({ where: { userId } });
  const libraryFull = { error: `У бібліотеці вже ${MAP_CREATURE_LIMITS.imagesPerUser} зображень — видаліть непотрібне` };
  if (imageCount >= MAP_CREATURE_LIMITS.imagesPerUser) return libraryFull;
  const stored = await store(file, `token-images/${userId}`);
  if ("error" in stored) return stored;
  try {
    const created = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM "user" WHERE user_id = ${userId} FOR UPDATE`;
      if (await tx.userTokenImage.count({ where: { userId } }) >= MAP_CREATURE_LIMITS.imagesPerUser) return false;
      await tx.userTokenImage.create({ data: { userId, imageKey: stored.key, folderId } });
      return true;
    });
    if (created) return stored;
  } catch (error) {
    await deleteStoredImage(stored.key);
    throw error;
  }
  await deleteStoredImage(stored.key);
  return libraryFull;
}

export async function listImageLibrary(userId: number) {
  const [folders, images] = await Promise.all([
    prisma.userImageFolder.findMany({ where: { userId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.userTokenImage.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { imageKey: true, folderId: true } }),
  ]);
  return { folders, images };
}

export function createImageFolder(userId: number, name: string) {
  return prisma.userImageFolder.upsert({ where: { userId_name: { userId, name } }, create: { userId, name }, update: {}, select: { id: true, name: true } });
}

export async function moveLibraryImage(userId: number, imageKey: string, folderId: number | null): Promise<GameSessionResult<null>> {
  if (folderId !== null && !(await prisma.userImageFolder.findFirst({ where: { id: folderId, userId }, select: { id: true } }))) return { ok: false, error: "not_found" };
  const changed = await prisma.userTokenImage.updateMany({ where: { imageKey, userId }, data: { folderId } });
  return changed.count ? { ok: true, value: null } : { ok: false, error: "token_image_gone" };
}

/// Вигляд спільний для однакових істот кімнати: майстер замінює «дракона», а не одного з трьох.
/// Істота з власним імʼям — окремий персонаж: корчмар-простолюдин не перефарбовує стражника-простолюдина.
export function buildCreatureLookFilter(sessionId: number, creature: { creatureKey: string; ruleset: MapCreatureRuleset; customName: string | null }) {
  return { gameSessionId: sessionId, creatureKey: creature.creatureKey, ruleset: creature.ruleset, customName: creature.customName };
}

export async function setMapCreatureImage(sessionId: number, userId: number, creatureId: number, imageKey: string | null): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (imageKey !== null && !(await isOwnTokenImage(userId, imageKey))) return { ok: false, error: "token_image_gone" };
  const creature = await prisma.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId }, select: { creatureKey: true, ruleset: true, customName: true } });
  if (!creature) return { ok: false, error: "creature_gone" };
  const alike = buildCreatureLookFilter(sessionId, creature);
  const images = await findCreatureTokenImages(prisma, sessionId, creature);
  if (images) await saveCreatureTokenImages(prisma, sessionId, creature, { ...images, map: imageKey === null ? [] : [imageKey] });
  await prisma.gameMapCreature.updateMany({ where: alike, data: { customImageKey: imageKey } });
  await signalCreatureWorlds(prisma, alike);
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

type CreatureLook = { creatureKey: string; ruleset: MapCreatureRuleset; customName: string | null };

const buildTokenImagesKey = (sessionId: number, { creatureKey, ruleset, customName }: CreatureLook) => ({ gameSessionId: sessionId, creatureKey, ruleset, customName: customName ?? "" });

export async function findCreatureTokenImages(db: Prisma.TransactionClient, sessionId: number, creature: CreatureLook): Promise<TokenImages | null> {
  const row = await db.gameCreatureTokenImages.findUnique({ where: { gameSessionId_creatureKey_ruleset_customName: buildTokenImagesKey(sessionId, creature) }, select: { images: true } });
  return row && parseTokenImages(row.images);
}

export async function saveCreatureTokenImages(db: Prisma.TransactionClient, sessionId: number, creature: CreatureLook, images: TokenImages) {
  const key = buildTokenImagesKey(sessionId, creature);
  if (!listTokenImageKeys(images).length) return db.gameCreatureTokenImages.deleteMany({ where: key });
  return db.gameCreatureTokenImages.upsert({ where: { gameSessionId_creatureKey_ruleset_customName: key }, create: { ...key, images }, update: { images } });
}

async function redressAlikeCreatures(tx: Prisma.TransactionClient, alike: ReturnType<typeof buildCreatureLookFilter>, keys: string[]) {
  const creatures = await tx.gameMapCreature.findMany({ where: alike, orderBy: { id: "asc" }, select: { id: true, customImageKey: true } });
  const dealt = redealMapTokens(keys, creatures.map((creature) => creature.customImageKey));
  for (const [at, { id, customImageKey }] of creatures.entries()) {
    if (dealt[at] !== customImageKey) await tx.gameMapCreature.update({ where: { id }, data: { customImageKey: dealt[at] } });
  }
}

const hasSameKeys = (left: string[], right: string[]) => left.length === right.length && left.every((key) => right.includes(key));

async function areOwnOrKeptImages(userId: number, images: TokenImages, kept: (string | null)[]): Promise<boolean> {
  const added = [...new Set(listTokenImageKeys(images))].filter((key) => !kept.includes(key));
  return (await prisma.userTokenImage.count({ where: { userId, imageKey: { in: added } } })) === added.length;
}

/// worn — токен саме цієї істоти; решті однакових токени роздаються наново лише коли набір на мапу змінився.
export async function setCreatureTokenImages(sessionId: number, userId: number, creatureId: number, images: TokenImages, worn: string | null = null): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const creature = await prisma.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId }, select: { creatureKey: true, ruleset: true, customName: true, customImageKey: true } });
  if (!creature) return { ok: false, error: "creature_gone" };
  const previous = await findCreatureTokenImages(prisma, sessionId, creature);
  const kept = [...(previous ? listTokenImageKeys(previous) : []), creature.customImageKey];
  if (!(await areOwnOrKeptImages(userId, images, kept))) return { ok: false, error: "token_image_gone" };
  const alike = buildCreatureLookFilter(sessionId, creature);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    await saveCreatureTokenImages(tx, sessionId, creature, images);
    if (!previous || !hasSameKeys(previous.map, images.map)) await redressAlikeCreatures(tx, alike, images.map);
    if (worn !== null && images.map.includes(worn)) await tx.gameMapCreature.update({ where: { id: creatureId }, data: { customImageKey: worn } });
  });
  await signalCreatureWorlds(prisma, alike);
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

/// Герой носить перший токен набору: гравець міняє вигляд, переставляючи його наперед.
export async function setHeroTokenImages(sessionId: number, userId: number, heroId: number, images: TokenImages): Promise<GameSessionResult<null>> {
  const [membership, hero] = await Promise.all([
    findMembership(sessionId, userId),
    prisma.gameSessionMember.findFirst({ where: { id: heroId, gameSessionId: sessionId, persId: { not: null } }, select: { userId: true, tokenImages: true } }),
  ]);
  if (!membership) return { ok: false, error: "not_found" };
  if (membership.gameSession.archivedAt) return { ok: false, error: "archived" };
  if (!hero) return { ok: false, error: "not_found" };
  if (membership.role !== "GM" && hero.userId !== userId) return { ok: false, error: "forbidden" };
  const previous = parseTokenImages(hero.tokenImages);
  if (!(await areOwnOrKeptImages(userId, images, previous ? listTokenImageKeys(previous) : []))) return { ok: false, error: "token_image_gone" };
  await prisma.gameSessionMember.update({ where: { id: heroId }, data: { tokenImages: toStoredHeroImages(images) } });
  await signalGameSession(sessionId, "members");
  return { ok: true, value: null };
}

const toStoredHeroImages = (images: TokenImages) => (listTokenImageKeys(images).length ? images : Prisma.DbNull);

export async function deleteTokenImage(userId: number, imageKey: string): Promise<GameSessionResult<null>> {
  if (!(await isOwnTokenImage(userId, imageKey))) return { ok: true, value: null };
  const [roomsUsingImage, creatureSets, heroes] = await Promise.all([
    findRoomsUsingImage(imageKey),
    prisma.gameCreatureTokenImages.findMany({ where: { OR: findSetsWith("images", imageKey) } }),
    prisma.gameSessionMember.findMany({ where: { OR: findSetsWith("tokenImages", imageKey) }, select: { id: true, gameSessionId: true, tokenImages: true } }),
  ]);
  await prisma.$transaction(async (tx) => {
    await signalCreatureWorlds(tx, { customImageKey: imageKey });
    await tx.gameSceneObject.deleteMany({ where: { imageKey } });
    await tx.userTokenImage.deleteMany({ where: { userId, imageKey } });
    for (const { gameSessionId, creatureKey, ruleset, customName, images } of creatureSets) {
      const creature = { creatureKey, ruleset, customName: customName || null };
      const left = dropTokenImage(parseTokenImages(images) ?? NO_TOKEN_IMAGES, imageKey);
      await saveCreatureTokenImages(tx, gameSessionId, creature, left);
      await redressAlikeCreatures(tx, buildCreatureLookFilter(gameSessionId, creature), left.map);
    }
    for (const { id, tokenImages } of heroes) {
      await tx.gameSessionMember.update({ where: { id }, data: { tokenImages: toStoredHeroImages(dropTokenImage(parseTokenImages(tokenImages) ?? NO_TOKEN_IMAGES, imageKey)) } });
    }
  });
  const rooms = new Set([...roomsUsingImage, ...creatureSets.map((set) => set.gameSessionId), ...heroes.map((hero) => hero.gameSessionId)]);
  await Promise.all([...rooms].map((sessionId) => signalGameSession(sessionId, "session")));
  await deleteStoredImage(imageKey);
  return { ok: true, value: null };
}

function findSetsWith<Field extends "images" | "tokenImages">(field: Field, imageKey: string) {
  const matching = [
    { path: ["map"], array_contains: [imageKey] },
    ...["portrait", "lying", "fallen"].map((slot) => ({ path: [slot], equals: imageKey })),
  ];
  return matching.map((filter) => ({ [field]: filter }) as Record<Field, typeof filter>);
}

/// Істота з цим зображенням повертається до стандартного вигляду, а обʼєкт без картинки зникає з мапи.
async function findRoomsUsingImage(imageKey: string): Promise<number[]> {
  const [creatures, objects] = await Promise.all([
    prisma.gameMapCreature.findMany({ where: { customImageKey: imageKey }, distinct: ["gameSessionId"], select: { gameSessionId: true } }),
    prisma.gameSceneObject.findMany({ where: { imageKey }, select: { scene: { select: { sessionId: true } } } }),
  ]);
  return [...new Set([...creatures.map((creature) => creature.gameSessionId), ...objects.map((object) => object.scene.sessionId)])];
}

export async function isOwnTokenImage(userId: number, imageKey: string): Promise<boolean> {
  return (await prisma.userTokenImage.count({ where: { userId, imageKey } })) > 0;
}
