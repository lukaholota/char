import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { applyHitPointChange, findCreatureHitPoints, rollCreatureMaxHitPoints, type HitPointChange } from "@/rules/creature-hit-points";
import { readCreatureResources } from "@/rules/game-creature-resources";
import type { TokenLight } from "@/rules/game-lighting";
import { clampTokenPosition, findPastePosition, OFF_MAP_REACH, type TokenPosition } from "@/rules/game-map";
import {
  MAP_CREATURE_LIMITS,
  findCreatureGroupKey,
  findFreeCreatureNumbers,
  type CreatureBorderColor,
  type CreatureTokenSize,
  type MapCreatureRuleset,
  type NewMapCreatures,
  type TokenNameMode,
} from "@/rules/game-map-creatures";
import { dealMapTokens, findCreatureLookId } from "@/rules/token-images";
import { findViewedSceneId } from "@/rules/game-scenes";
import { findCreatureHitPointFloor, parseCampaignHouseRules } from "@/rules/house-rules";
import { canSummon, type SummonRequest } from "@/rules/summon-spells";
import { isTokenInvisible } from "@/rules/token-conditions";
import type { TokenTransform } from "@/rules/token-transform";
import { removeDefeatedCombatants, removeKeepingTurn } from "@/server/db/game-combat";
import { HAS_FLAT_MAP } from "@/server/db/game-scenes";
import { findRoomCreature } from "@/server/db/room-creatures";
import { signalWithin } from "@/server/db/game-session-signals";
import { signalGameWorld } from "@/server/db/game-worlds";
import { linkPersCreature } from "@/server/db/linked-creatures";
import { findActiveGmSession, findMembership, findRoomHero, signalGameSession, type GameSessionFailure, type GameSessionResult } from "@/server/db/game-sessions";
import { buildCreatureLookFilter, findCreatureTokenImages, isOwnTokenImage, saveCreatureTokenImages } from "@/server/db/token-images";
import { signalCreatureWorlds } from "@/server/db/world-wearers";

const fail = (error: GameSessionFailure) => ({ ok: false as const, error });

/// Майстер керує будь-якою істотою, гравець — лише тією, яку майстер передав його героєві.
export async function findCreatureCommand(sessionId: number, userId: number, creatureId: number): Promise<GameSessionResult<{ isGm: boolean }>> {
  const [membership, creature] = await Promise.all([
    findMembership(sessionId, userId),
    prisma.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId }, select: { controller: { select: { userId: true } } } }),
  ]);
  if (!membership) return fail("not_found");
  if (membership.gameSession.archivedAt) return fail("archived");
  if (!creature) return fail("creature_gone");
  if (membership.role !== "GM" && creature.controller?.userId !== userId) return fail("forbidden");
  return { ok: true, value: { isGm: membership.role === "GM" } };
}

/// heroId null повертає істоту майстрові.
export async function setMapCreatureController(sessionId: number, userId: number, creatureId: number, heroId: number | null): Promise<GameSessionResult<null>> {
  const [gm, hero] = await Promise.all([findActiveGmSession(sessionId, userId), heroId === null ? null : findRoomHero(sessionId, heroId)]);
  if (!gm.ok) return gm;
  if (heroId !== null && hero?.persId == null) return fail("bad_pers");
  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ former: number | null }[]>`
      SELECT m.user_id AS former FROM game_map_creature c LEFT JOIN game_session_member m ON m.game_session_member_id = c.controller_member_id
      WHERE c.game_map_creature_id = ${creatureId} AND c.game_session_id = ${sessionId} FOR UPDATE OF c`;
    if (!locked) return fail("creature_gone");
    const { conditions, controller, worldActors } = await tx.gameMapCreature.update({
      where: { id: creatureId }, data: { controllerMemberId: heroId },
      select: { conditions: true, controller: { select: { userId: true } }, worldActors: { select: { world: { select: { sceneId: true } } } } },
    });
    /// Невидиму істоту сервер показує лише її власникові, тож старий і новий мусять перечитати світ.
    const owners = [locked.former, controller?.userId].flatMap((id) => id ?? []);
    for (const { world } of worldActors) await signalGameWorld(sessionId, world.sceneId, isTokenInvisible(conditions), owners, tx);
    await signalWithin(tx, sessionId, "session");
    return { ok: true as const, value: null };
  });
}

export async function addMapCreatures(sessionId: number, userId: number, input: NewMapCreatures): Promise<GameSessionResult<{ name: string }>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (input.imageKey && !(await isOwnTokenImage(userId, input.imageKey))) return fail("token_image_gone");
  const linked = await linkPersCreature(userId, input);
  if (!linked) return fail("bad_pers");
  return placeSceneCreatures(sessionId, findGmSceneId(gm.value), linked, {});
}

/// Гравець кличе істоту заклинанням на сцену, яку бачить: вона стає там, куди він дивиться, і керує нею його герой.
export async function summonMapCreature(sessionId: number, userId: number, summon: SummonRequest, persId?: number): Promise<GameSessionResult<{ name: string }>> {
  const [membership, hero] = await Promise.all([
    findMembership(sessionId, userId),
    prisma.gameSessionMember.findFirst({ where: { gameSessionId: sessionId, userId, persId: persId ?? { not: null } }, orderBy: { heroSlot: "asc" }, select: { id: true, pers: { select: { ruleset: true } } } }),
  ]);
  if (!membership) return fail("not_found");
  if (membership.gameSession.archivedAt) return fail("archived");
  if (!hero?.pers) return fail("no_map");
  if (!canSummon(hero.pers.ruleset, summon.spellEngName, summon.creatureKey)) return fail("bad_creature");
  const sceneId = findViewedSceneId({ activeSceneId: membership.gameSession.activeSceneId, openSceneId: membership.openSceneId });
  const input = { creatureKey: summon.creatureKey, ruleset: hero.pers.ruleset, count: 1, customName: null };
  return placeSceneCreatures(sessionId, sceneId, input, { tokenX: summon.position.x, tokenY: summon.position.y, controllerMemberId: hero.id });
}

const SCENE_GROUND = { mapImageKey: true, world: { select: { id: true } } } as const;

/// У 3D-світі істота спершу без місця: точку опори дає лише команда світу.
const hasGround = (scene: { mapImageKey: string | null; world: unknown }) => scene.mapImageKey !== null || scene.world !== null;

type CreaturePlacement = { tokenX?: number; tokenY?: number; controllerMemberId?: number };

async function placeSceneCreatures(sessionId: number, sceneId: number | null, input: NewMapCreatures, placement: CreaturePlacement): Promise<GameSessionResult<{ name: string }>> {
  const entry = await findRoomCreature(input.creatureKey, input.ruleset);
  if (!entry) return fail("bad_creature");
  if (sceneId === null) return fail("no_map");
  const added = await prisma.$transaction(async (tx) => {
    // Рядок кімнати під замком: два швидкі додавання не візьмуть ті самі номери.
    await tx.$queryRaw`SELECT 1 FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    const scene = await tx.gameScene.findFirst({ where: { id: sceneId, sessionId }, select: SCENE_GROUND });
    if (!scene || !hasGround(scene)) return fail("no_map");
    const { controllerMemberId } = placement;
    const ids = await createSceneCreatures(tx, { id: sceneId, sessionId }, input, entry.hp, scene.world ? { controllerMemberId } : placement);
    return ids ? { ok: true as const, value: { name: input.customName ?? entry.name } } : fail("creature_limit");
  });
  if (added.ok) await signalGameSession(sessionId, "session");
  return added;
}

/// Лише під замком кімнати чи світу: інакше двоє візьмуть ті самі номери. null — на сцені вже немає місця.
export async function createSceneCreatures(tx: Prisma.TransactionClient, scene: { id: number; sessionId: number }, input: NewMapCreatures, hp: string, placement: CreaturePlacement): Promise<number[] | null> {
  const existing = await tx.gameMapCreature.findMany({ where: { gameSceneId: scene.id }, select: { creatureKey: true, ruleset: true, customName: true, number: true, customImageKey: true } });
  if (existing.length + input.count > MAP_CREATURE_LIMITS.perScene) return null;
  const group = findCreatureGroupKey(input);
  const taken = existing.filter((row) => findCreatureGroupKey(row) === group).map((row) => row.number);
  const look = await tx.gameMapCreature.findFirst({ where: buildCreatureLookFilter(scene.sessionId, input), select: { isCutout: true, customImageKey: true } });
  const images = input.imageKey ? null : await findCreatureTokenImages(tx, scene.sessionId, input);
  const dealt = dealMapTokens(images?.map ?? [], findWornTokens(existing, input), input.count);
  const created = await tx.gameMapCreature.createManyAndReturn({
    data: findFreeCreatureNumbers(taken, input.count).map((number, at) => {
      const hpMax = rollCreatureMaxHitPoints(hp);
      return { gameSessionId: scene.sessionId, gameSceneId: scene.id, creatureKey: input.creatureKey, ruleset: input.ruleset, number, customName: input.customName, hpMax, hpCurrent: hpMax, isCutout: look?.isCutout ?? false, customImageKey: input.imageKey ?? dealt[at] ?? look?.customImageKey ?? null, ...placement };
    }),
    select: { id: true },
  });
  return created.map(({ id }) => id);
}

type WornLook = { creatureKey: string; ruleset: string; customName: string | null };

function findWornTokens(creatures: (WornLook & { customImageKey: string | null })[], alike: WornLook) {
  return creatures.filter((creature) => findCreatureLookId(creature) === findCreatureLookId(alike)).map((creature) => creature.customImageKey);
}

/// Копія на тій самій карті — нова істота: свій номер і хіти, без станів. На іншій карті це той самий НІП, що перейшов: хіти, стани й номер, якщо він вільний, лишаються.
export async function duplicateMapCreature(sessionId: number, userId: number, creatureId: number, step: number, sceneId: number, pastedAt: TokenPosition | null = null): Promise<GameSessionResult<{ id: number }>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const duplicated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    const [original, scene] = await Promise.all([tx.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId } }), tx.gameScene.findFirst({ where: { id: sceneId, sessionId }, select: SCENE_GROUND })]);
    if (!original?.gameSceneId) return fail("creature_gone");
    if (!scene || !hasGround(scene)) return fail("no_map");
    const entry = await findRoomCreature(original.creatureKey, original.ruleset);
    if (!entry) return fail("bad_creature");
    const siblings = await tx.gameMapCreature.findMany({ where: { gameSceneId: sceneId }, select: { creatureKey: true, ruleset: true, customName: true, number: true, customImageKey: true } });
    if (siblings.length >= MAP_CREATURE_LIMITS.perScene) return fail("creature_limit");
    const group = findCreatureGroupKey(original);
    const taken = siblings.filter((row) => findCreatureGroupKey(row) === group).map((row) => row.number);
    const isWalking = original.gameSceneId !== sceneId;
    const [number] = isWalking && !taken.includes(original.number) ? [original.number] : findFreeCreatureNumbers(taken, 1);
    const at = scene.world ? null : pastedAt ?? (original.tokenX === null || original.tokenY === null ? null : findPastePosition({ x: original.tokenX, y: original.tokenY }, step, OFF_MAP_REACH));
    const hpMax = rollCreatureMaxHitPoints(entry.hp);
    const { id: _id, createdAt: _createdAt, groupKey: _groupKey, conditions, exhaustionLevel, resources, ...look } = original;
    const state = isWalking ? { conditions, exhaustionLevel, floor: null } : { hpMax, hpCurrent: hpMax, hpTemp: 0 };
    const copiedResources = readCreatureResources(resources).map((resource) => isWalking ? resource : { ...resource, remaining: resource.max });
    const images = isWalking ? null : await findCreatureTokenImages(tx, sessionId, original);
    const [dealt] = dealMapTokens(images?.map ?? [], findWornTokens(siblings, original), 1);
    const copy = await tx.gameMapCreature.create({ data: { ...look, ...state, customImageKey: dealt ?? original.customImageKey, resources: copiedResources, gameSceneId: sceneId, number, tokenX: at?.x ?? null, tokenY: at?.y ?? null }, select: { id: true } });
    return { ok: true as const, value: copy };
  });
  if (duplicated.ok) await signalGameSession(sessionId, "session");
  return duplicated;
}

/// Нове імʼя переносить істоту в іншу групу нумерації, тому номер береться найменший вільний у новій групі.
export async function renameMapCreature(sessionId: number, userId: number, creatureId: number, customName: string | null): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const renamed = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    const creature = await tx.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId }, select: { gameSceneId: true, creatureKey: true, ruleset: true, customName: true } });
    if (!creature) return fail("creature_gone");
    if (creature.customName === customName) return { ok: true as const, value: false };
    const group = findCreatureGroupKey({ ...creature, customName });
    const siblings = await tx.gameMapCreature.findMany({ where: { gameSceneId: creature.gameSceneId, id: { not: creatureId } }, select: { creatureKey: true, ruleset: true, customName: true, number: true } });
    const [number] = findFreeCreatureNumbers(siblings.filter((row) => findCreatureGroupKey(row) === group).map((row) => row.number), 1);
    await tx.gameMapCreature.update({ where: { id: creatureId }, data: { customName, number } });
    const renamedLook = { ...creature, customName };
    const images = await findCreatureTokenImages(tx, sessionId, creature);
    if (images && !(await findCreatureTokenImages(tx, sessionId, renamedLook))) await saveCreatureTokenImages(tx, sessionId, renamedLook, images);
    return { ok: true as const, value: true };
  });
  if (!renamed.ok) return renamed;
  if (renamed.value) await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

export async function moveMapCreature(sessionId: number, userId: number, creatureId: number, position: TokenPosition, floor?: number | null): Promise<GameSessionResult<null>> {
  const command = await findCreatureCommand(sessionId, userId, creatureId);
  if (!command.ok) return command;
  const at = command.value.isGm ? position : clampTokenPosition(position);
  const moved = await prisma.gameMapCreature.updateMany({
    where: { id: creatureId, gameSessionId: sessionId, scene: HAS_FLAT_MAP },
    data: { tokenX: at.x, tokenY: at.y, floor },
  });
  if (!moved.count) return fail("creature_gone");
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

/// creatureId null прибирає всіх істот сцени, яку зараз відкрито в майстра.
export async function removeMapCreatures(sessionId: number, userId: number, creatureId: number | null): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const sceneId = findGmSceneId(gm.value);
  const target = creatureId !== null ? { id: creatureId } : sceneId !== null ? { gameSceneId: sceneId } : null;
  if (!target) return { ok: true, value: null };
  const removed = await prisma.$transaction((tx) => removeKeepingTurn(tx, sessionId, () => tx.gameMapCreature.deleteMany({ where: { gameSessionId: sessionId, ...target } })));
  if (creatureId !== null && !removed.count) return fail("creature_gone");
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

export async function setMapCreatureSize(sessionId: number, userId: number, creatureId: number, size: CreatureTokenSize): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const resized = await prisma.gameMapCreature.updateMany({ where: { id: creatureId, gameSessionId: sessionId }, data: { tokenSize: size } });
  if (!resized.count) return fail("creature_gone");
  await signalCreatureWorlds(prisma, { id: creatureId });
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

export async function transformMapCreature(sessionId: number, userId: number, creatureId: number, transform: TokenTransform): Promise<GameSessionResult<null>> {
  const command = await findCreatureCommand(sessionId, userId, creatureId);
  if (!command.ok) return command;
  const changed = await prisma.gameMapCreature.updateMany({ where: { id: creatureId, gameSessionId: sessionId }, data: { tokenRotation: transform.rotation, tokenScalePercent: transform.scale } });
  if (!changed.count) return fail("creature_gone");
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

export async function setMapCreatureElevation(sessionId: number, userId: number, creatureId: number, elevationFeet: number): Promise<GameSessionResult<null>> {
  const command = await findCreatureCommand(sessionId, userId, creatureId);
  if (!command.ok) return command;
  const changed = await prisma.gameMapCreature.updateMany({ where: { id: creatureId, gameSessionId: sessionId }, data: { elevationFeet } });
  if (!changed.count) return fail("creature_gone");
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

export async function setMapCreatureLight(sessionId: number, userId: number, creatureId: number, light: TokenLight): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const changed = await prisma.gameMapCreature.updateMany({ where: { id: creatureId, gameSessionId: sessionId }, data: { lightBrightFeet: light.brightFeet, lightDimFeet: light.dimFeet } });
  if (!changed.count) return fail("creature_gone");
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

/// Вибір стосується картинки, тож змінює всіх, хто ділить цей вигляд, а не одну істоту.
export async function setMapCreatureCutout(sessionId: number, userId: number, creatureId: number, isCutout: boolean): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const creature = await prisma.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId }, select: { creatureKey: true, ruleset: true, customName: true } });
  if (!creature) return fail("creature_gone");
  const alike = buildCreatureLookFilter(sessionId, creature);
  await prisma.gameMapCreature.updateMany({ where: alike, data: { isCutout } });
  await signalCreatureWorlds(prisma, alike);
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

export async function changeMapCreatureHitPoints(sessionId: number, userId: number, creatureId: number, change: HitPointChange): Promise<GameSessionResult<null>> {
  const command = await findCreatureCommand(sessionId, userId, creatureId);
  if (!command.ok) return command;
  const placed = await prisma.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId }, select: { creatureKey: true, ruleset: true } });
  const statblockHp = placed ? (await findRoomCreature(placed.creatureKey, placed.ruleset))?.hp : undefined;
  const changed = await prisma.$transaction(async (tx) => {
    const [session] = await tx.$queryRaw<{ house_rules: unknown }[]>`SELECT house_rules FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    const [creature] = await tx.$queryRaw<{ creature_key: string; ruleset: MapCreatureRuleset; hp_max: number | null; hp_current: number | null; hp_temp: number }[]>`
      SELECT creature_key, ruleset, hp_max, hp_current, hp_temp FROM game_map_creature
      WHERE game_map_creature_id = ${creatureId} AND game_session_id = ${sessionId} FOR UPDATE`;
    if (!creature) return fail("creature_gone");
    const stored = { hpMax: creature.hp_max, hpCurrent: creature.hp_current, hpTemp: creature.hp_temp };
    const next = applyHitPointChange(findCreatureHitPoints(stored, statblockHp), change, findCreatureHitPointFloor(parseCampaignHouseRules(session?.house_rules)));
    if (!next) return fail("no_hit_points");
    await tx.gameMapCreature.update({ where: { id: creatureId }, data: { hpMax: next.max, hpCurrent: next.current, hpTemp: next.temp ?? 0 } });
    if (next.current <= 0) await removeDefeatedCombatants(tx, sessionId);
    return { ok: true as const, value: null };
  });
  if (changed.ok) await signalGameSession(sessionId, "session");
  return changed;
}

export async function setCreatureNameMode(sessionId: number, userId: number, mode: TokenNameMode): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  await prisma.gameSession.update({ where: { id: sessionId }, data: { creatureNameMode: mode } });
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

function findGmSceneId(membership: { openSceneId: number | null; gameSession: { activeSceneId: number | null } }): number | null {
  return findViewedSceneId({ activeSceneId: membership.gameSession.activeSceneId, openSceneId: membership.openSceneId });
}

export async function setMapCreatureNameHidden(sessionId: number, userId: number, creatureId: number, isNameHidden: boolean): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const changed = await prisma.gameMapCreature.updateMany({ where: { id: creatureId, gameSessionId: sessionId }, data: { isNameHidden } });
  if (!changed.count) return fail("creature_gone");
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}

export async function setMapCreatureBorderColor(sessionId: number, userId: number, creatureId: number, borderColor: CreatureBorderColor): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const changed = await prisma.gameMapCreature.updateMany({ where: { id: creatureId, gameSessionId: sessionId }, data: { borderColor } });
  if (!changed.count) return fail("creature_gone");
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}
