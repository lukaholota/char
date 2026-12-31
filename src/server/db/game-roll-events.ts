import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createSharedRead } from "@/server/db/shared-read";
import { buildSecretRollLabel, canSeeGameRoll, canSeeGameRollValues, canSeeHiddenCreature, EMPTY_GAME_ROLL, hideRollerName, isBareCast, type GameRoll, type GameRollSource, type GameRollVisibility, type HiddenCreature } from "@/rules/game-roll";
import { buildGameRollHeroTargetView, type GameRollHeroTargetDraft, type GameRollHeroTargetView, type StoredHeroTarget } from "@/rules/game-roll-hero-target";
import { buildGameRollSavesView, splitSaveDamage, type GameRollSavesDraft, type GameRollSavesView, type StoredSaves } from "@/rules/game-roll-saves";
import { buildGameRollTargetView, type GameRollTargetDraft, type GameRollTargetView } from "@/rules/game-roll-target";
import { findAttackHit } from "@/rules/game-roll-target";
import type { DamageDefenseNote } from "@/rules/damage-parts";
import { applyDamageReviewChoices, parseDamageReviewChoices, resolveReviewedDamage, type DamageReview } from "@/rules/damage-review";
import { parseCampaignHouseRules } from "@/rules/house-rules";
import { findViewedSceneId } from "@/rules/game-scenes";
import { toEntitySlug } from "@/lib/slug-utils";
import type { RollTargetRef, RollTargets } from "@/rules/map-target-picks";
import { findCastShape, isVolumeFromCaster } from "@/rules/world3d/spells/spatial-profile";
import { takeRolledInitiative } from "@/server/db/game-combat";
import { applyReviewedHeroDamage, buildHeroDamageReview, changeHeroTargetHitPoints, damageHeroSaveRows, revertHeroHitPoints, type RestoredHero } from "@/server/db/game-hero-damage";
import { findRoomHeroes, type RoomHero } from "@/server/db/game-room-heroes";
import { findCreatureCommand } from "@/server/db/game-map-creatures";
import { addUnseenTargets } from "@/server/db/game-roll-area";
import { applyReviewedCreatureDamage, applyRollTarget, applySaveTargets, findCastTargets, findHiddenCreature, revertRollDamage, revertSaveDamage, type StoredCastTarget } from "@/server/db/game-roll-target";
import { buildHeroAvatarUrl, buildMemberName, findActiveGmSession, GAME_SESSION_SIGNAL_CHANNEL, isBindablePers, signalGameSession, signalRollChanged, type GameSessionResult } from "@/server/db/game-sessions";
import { countToldRooms, endZones } from "@/server/db/game-world-zone-end";
import { refreshRolledCreatures } from "@/server/db/linked-creatures";
import { findRoomCreature } from "@/server/db/room-creatures";

export type GameRollEventView = {
  seq: number;
  authorUserId: number | null;
  authorName: string;
  persName: string | null;
  avatarUrl: string | null;
  source: GameRollSource;
  visibility: GameRollVisibility;
  label: string;
  roll: GameRoll | null;
  total: number | null;
  rolledAt: string;
  createdAt: string;
  target: GameRollTargetView | null;
  saves: GameRollSavesView | null;
  heroTarget: GameRollHeroTargetView | null;
  /// Істота, що кинула; невидиму гравцям не називаємо.
  fromCreatureId?: number;
  /// На кого чари без кидка; невидимих глядачеві тут немає.
  castTargets?: RollTargetRef[];
  isCancelled?: true;
  cancelsSeq?: number;
  restoredHeroes?: RestoredHero[];
  /// Рядки шкоди бачить лише майстер: захисти цілі зі статблоку гравцям не показуємо.
  damageReview?: DamageReview;
  confirmsSeq?: number;
};

export type GameRollDraft = {
  idempotencyKey: string;
  visibility: GameRollVisibility;
  source: "CHARACTER" | "FREE" | "MESSAGE";
  persId: number | null;
  label: string;
  roll: GameRoll;
  rolledAt: Date;
  target: GameRollTargetDraft | null;
  saves?: GameRollSavesDraft | null;
  heroTarget?: GameRollHeroTargetDraft | null;
  isInitiative?: boolean;
  fromCreatureId?: number | null;
  castTargets?: RollTargets;
};

export type GameRollViewer = { userId: number; isGm: boolean };

const EVENT_SELECT = {
  seq: true,
  authorUserId: true,
  authorName: true,
  persName: true,
  source: true,
  visibility: true,
  label: true,
  roll: true,
  total: true,
  rolledAt: true,
  createdAt: true,
  targetCreatureId: true,
  targetName: true,
  rollKind: true,
  targetAc: true,
  isHit: true,
  hpBefore: true,
  hpChange: true,
  hpChangeUndone: true,
  pers: { select: { portraitKey: true, gameSessionMembers: { select: { gameSessionId: true, tokenImages: true } } } },
  gameSessionId: true,
  author: { select: { image: true } },
} satisfies Prisma.GameRollEventSelect;

type EventRow = Prisma.GameRollEventGetPayload<{ select: typeof EVENT_SELECT }>;
/// targetDamage — шкода по істоті після її опорів; heroTarget тримає свою.
/// isCancelled — майстер скасував кидок; cancelsSeq і restoredHeroes — у самої події скасування.
/// hiddenTarget, hiddenRoller — ціль чи автор удару, невидимі на мить кидка; hiddenRoller несе подія скасування чи підтвердження.
/// damageReview — шкода гравця чекала майстра; confirmsSeq — у події, якою майстер її наніс.
/// name — назва істоти на мить кидка: за нею підпис очищають для гравців.
type HiddenRoller = HiddenCreature & { name?: string };
type StoredRoll = GameRoll & { saves?: StoredSaves; heroTarget?: StoredHeroTarget; targetDamage?: { damage: number; damageDefenses: DamageDefenseNote[]; tempHpChange?: number }; isCancelled?: true; cancelsSeq?: number; restoredHeroes?: RestoredHero[]; damageReview?: DamageReview; confirmsSeq?: number; fromCreature?: { id: number; isHidden: boolean } & HiddenRoller; hiddenTarget?: HiddenCreature; hiddenRoller?: HiddenRoller; castTargets?: StoredCastTarget[] };

function toEventView(row: EventRow, viewer: GameRollViewer): GameRollEventView {
  const visibility = row.visibility as GameRollVisibility;
  const { saves, heroTarget, targetDamage, isCancelled, cancelsSeq, restoredHeroes, damageReview, confirmsSeq, fromCreature, hiddenTarget, hiddenRoller, castTargets, ...roll } = row.roll as unknown as StoredRoll;
  const hasValues = canSeeGameRollValues(visibility, viewer);
  const roller = fromCreature?.isHidden ? fromCreature : hiddenRoller;
  const isRollerSeen = canSeeHiddenCreature(roller, viewer);
  const shownHeroes = (restoredHeroes ?? []).flatMap(({ hidden, ...hero }) => (hasValues && canSeeHiddenCreature(hidden, viewer) ? [hero] : []));
  const shownTargets = (castTargets ?? []).flatMap(({ hidden, ...target }) => (hasValues && canSeeHiddenCreature(hidden, viewer) ? [target] : []));
  return {
    seq: Number(row.seq),
    authorUserId: row.authorUserId,
    authorName: row.authorName,
    persName: row.persName,
    avatarUrl: buildHeroAvatarUrl(row.pers?.gameSessionMembers.find((member) => member.gameSessionId === row.gameSessionId)?.tokenImages, row.pers?.portraitKey, row.author?.image),
    source: row.source as GameRollSource,
    visibility,
    label: hasValues ? (isRollerSeen ? row.label : hideRollerName(row.label, roller?.name)) : buildSecretRollLabel(roll),
    roll: hasValues ? (isRollerSeen ? roll : concealCaster(roll)) : null,
    total: hasValues ? row.total : null,
    rolledAt: row.rolledAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    target: hasValues && canSeeHiddenCreature(hiddenTarget, viewer) ? buildGameRollTargetView({ ...row, ...targetDamage }, viewer) : null,
    saves: hasValues ? buildGameRollSavesView(saves, viewer) : null,
    heroTarget: hasValues ? buildGameRollHeroTargetView(heroTarget, row.total, viewer) : null,
    ...(fromCreature && hasValues && isRollerSeen ? { fromCreatureId: fromCreature.id } : {}),
    ...(shownTargets.length ? { castTargets: shownTargets } : {}),
    ...(isCancelled ? { isCancelled } : {}),
    ...(cancelsSeq ? { cancelsSeq } : {}),
    ...(shownHeroes.length ? { restoredHeroes: shownHeroes } : {}),
    ...(damageReview ? { damageReview: viewer.isGm ? damageReview : { parts: [], isPending: damageReview.isPending } } : {}),
    ...(confirmsSeq ? { confirmsSeq } : {}),
  };
}

/// Місце чи зона, що росте з рук, видала б невидиму істоту.
function concealCaster(roll: GameRoll): GameRoll {
  const cue = roll.worldCue;
  if (!cue) return roll;
  const { area, volume, ...shown } = cue;
  const [ruleset, spell] = [cue.ruleset ?? "RULES_2014", cue.spell && toEntitySlug(cue.spell)];
  const isAreaShown = area && !findCastShape(ruleset, spell, area).isFromCaster;
  return { ...roll, worldCue: { ...shown, from: null, volume: volume && !isVolumeFromCaster(ruleset, spell, volume.shape) ? volume : null, ...(isAreaShown ? { area } : {}) } };
}

/// Має збігатися з canSeeGameRoll у src/rules/game-roll.ts — тест тримає їх разом.
export function buildVisibleEventFilter(viewer: GameRollViewer): Prisma.GameRollEventWhereInput {
  return { OR: [{ visibility: "PUBLIC" }, { authorUserId: viewer.userId }, ...(viewer.isGm ? [{ visibility: { in: ["GM", "SECRET"] } }] : [])] };
}

/// Рядки журналу з прихованими включно: назовні йдуть лише через readEventPage.
const readEventRows = createSharedRead((sessionId: number, afterSeq: number, limit: number) =>
  prisma.gameRollEvent.findMany({ where: { gameSessionId: sessionId, seq: { gt: afterSeq } }, orderBy: { seq: "asc" }, take: limit, select: EVENT_SELECT }));

/// lastSeq рахує й приховані від глядача події, тож клієнтові його не віддаємо.
export async function readEventPage(sessionId: number, viewer: GameRollViewer, afterSeq: number, limit: number): Promise<{ events: GameRollEventView[]; lastSeq: number; isLast: boolean }> {
  const rows = await readEventRows(sessionId, afterSeq, limit);
  const visible = rows.filter((row) => canSeeGameRoll(row.visibility as GameRollVisibility, { isAuthor: row.authorUserId === viewer.userId, isGm: viewer.isGm }));
  return { events: visible.map((row) => toEventView(row, viewer)), lastSeq: rows.length ? Number(rows[rows.length - 1].seq) : afterSeq, isLast: rows.length < limit };
}

export async function listEventsAfter(sessionId: number, viewer: GameRollViewer, afterSeq: number, limit: number): Promise<GameRollEventView[]> {
  return (await readEventPage(sessionId, viewer, afterSeq, limit)).events;
}

export async function findVisibleEvent(sessionId: number, viewer: GameRollViewer, seq: number): Promise<GameRollEventView | null> {
  const row = await prisma.gameRollEvent.findFirst({ where: { gameSessionId: sessionId, seq, ...buildVisibleEventFilter(viewer) }, select: EVENT_SELECT });
  return row && toEventView(row, viewer);
}

export async function listEventsBefore(sessionId: number, viewer: GameRollViewer, beforeSeq: number | null, limit: number): Promise<{ events: GameRollEventView[]; hasOlder: boolean }> {
  const rows = await prisma.gameRollEvent.findMany({
    where: { gameSessionId: sessionId, ...(beforeSeq !== null ? { seq: { lt: beforeSeq } } : {}), ...buildVisibleEventFilter(viewer) },
    orderBy: { seq: "desc" },
    take: limit + 1,
    select: EVENT_SELECT,
  });
  return { events: rows.slice(0, limit).reverse().map((row) => toEventView(row, viewer)), hasOlder: rows.length > limit };
}

export async function findLatestVisibleSeq(sessionId: number, viewer: GameRollViewer): Promise<number> {
  const latest = await prisma.gameRollEvent.findFirst({ where: { gameSessionId: sessionId, ...buildVisibleEventFilter(viewer) }, orderBy: { seq: "desc" }, select: { seq: true } });
  return latest ? Number(latest.seq) : 0;
}

/// Рядок сесії блокується на час вставки: seq видається в порядку комітів, і курсор клієнта ніколи не перескочить подію.
export async function insertGameRollEvent(sessionId: number, authorUserId: number, sentDraft: GameRollDraft): Promise<GameSessionResult<GameRollEventView>> {
  const sent = await findSentRoll(sessionId, authorUserId, sentDraft.idempotencyKey);
  if (sent) return { ok: true, value: sent };
  const author = await findRollAuthor(sessionId, authorUserId, sentDraft);
  if (!author.ok) return author;
  const draft = author.value.isGm ? sentDraft : await dropForeignRoller(sessionId, authorUserId, sentDraft);
  const authorViewer = { userId: authorUserId, isGm: author.value.isGm };
  const scene = { sessionId, sceneId: author.value.sceneId, author: authorViewer };
  if (!author.value.isGm && isGmOnlyRoll(draft) && draft.fromCreatureId == null) return { ok: false, error: "forbidden" };
  const { saves: areaSaves, unseen } = await addUnseenTargets(scene, draft);
  const [heroes] = await Promise.all([
    findRoomHeroes(sessionId, [...(areaSaves?.persIds ?? []), ...(draft.heroTarget ? [draft.heroTarget.persId] : [])]),
    refreshRolledCreatures(sessionId, [...(areaSaves?.creatureIds ?? []), ...(draft.target ? [draft.target.creatureId] : [])]),
  ]);
  return prisma.$transaction(async (tx) => {
    const [session] = await tx.$queryRaw<{ last_event_seq: bigint; archived_at: Date | null; house_rules: unknown }[]>`
      SELECT last_event_seq, archived_at, house_rules FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    if (!session) return { ok: false as const, error: "not_found" as const };
    const existing = await tx.gameRollEvent.findUnique({
      where: { gameSessionId_authorUserId_idempotencyKey: { gameSessionId: sessionId, authorUserId, idempotencyKey: draft.idempotencyKey } },
      select: EVENT_SELECT,
    });
    if (existing) return { ok: true as const, value: toEventView(existing, authorViewer) };
    if (session.archived_at) return { ok: false as const, error: "archived" as const };
    const isStillMember = await tx.gameSessionMember.count({ where: { gameSessionId: sessionId, userId: authorUserId } });
    if (!isStillMember) return { ok: false as const, error: "forbidden" as const };
    const isReviewed = !author.value.isGm && draft.visibility !== "SELF" && isDamageAtTarget(draft) && parseCampaignHouseRules(session.house_rules).isDamageConfirmedByGm;
    const effect = draft.target ? await applyRollTarget(tx, scene, draft.target, draft.roll, isReviewed) : { ok: true as const, value: null };
    if (!effect.ok) return effect;
    const seq = session.last_event_seq + BigInt(1);
    const rolledSaves = areaSaves ? await applySaveTargets(tx, scene, areaSaves, splitSaveDamage(draft.roll, areaSaves.effect), heroes, unseen) : null;
    const saves = await damageHeroSaveRows(tx, sessionId, Number(seq), rolledSaves, heroes);
    const builtHeroTarget = draft.heroTarget ? buildHeroTarget(draft.heroTarget, heroes.get(draft.heroTarget.persId), draft.roll) : null;
    const heroReview = isReviewed && builtHeroTarget?.kind === "damage" ? buildHeroDamageReview(builtHeroTarget, draft.roll, heroes) : null;
    const heroTarget = heroReview ? builtHeroTarget : await changeHeroTargetHitPoints(tx, sessionId, Number(seq), builtHeroTarget, draft.roll, heroes);
    const targetDamage = effect.value?.damageDefenses.length || effect.value?.tempHpChange ? buildTargetDamage(effect.value.damage, effect.value.damageDefenses, effect.value.tempHpChange) : null;
    const damageReview = effect.value?.review ?? heroReview;
    const fromCreature = draft.fromCreatureId ? await findRollerCreature(tx, sessionId, draft.fromCreatureId) : null;
    const castTargets = draft.castTargets ? await findCastTargets(tx, scene, draft.castTargets) : [];
    const isPreparation = author.value.isScenePrivate && (effect.value !== null || castTargets.some((target) => "creatureId" in target) || (fromCreature !== null && isBareCast(draft)) || (saves !== null && saves.rows.every((row) => row.creatureId !== undefined)));
    await tx.gameSession.update({ where: { id: sessionId }, data: { lastEventSeq: seq, updatedAt: new Date() } });
    const created = await tx.gameRollEvent.create({
      data: {
        gameSessionId: sessionId,
        seq,
        authorUserId,
        persId: author.value.persId,
        idempotencyKey: draft.idempotencyKey,
        visibility: isPreparation && draft.visibility === "PUBLIC" ? "GM" : draft.visibility,
        source: draft.source,
        authorName: author.value.authorName,
        persName: author.value.persName,
        label: draft.label,
        roll: { ...draft.roll, ...(saves ? { saves } : {}), ...(heroTarget ? { heroTarget } : {}), ...(targetDamage ? { targetDamage } : {}), ...(damageReview ? { damageReview } : {}), ...(fromCreature ? { fromCreature } : {}), ...(effect.value?.hidden ? { hiddenTarget: effect.value.hidden } : {}), ...(castTargets.length ? { castTargets } : {}) } as unknown as Prisma.InputJsonValue,
        total: draft.roll.total,
        rolledAt: draft.rolledAt,
        ...effect.value?.columns,
      },
      select: EVENT_SELECT,
    });
    await tx.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "roll" })})`;
    const isInitiativeTaken = draft.isInitiative && author.value.persId !== null ? await takeRolledInitiative(tx, sessionId, author.value.persId, draft.roll.total) : false;
    if (isInitiativeTaken || effect.value?.columns.hpChange || effect.value?.tempHpChange || heroTarget?.isAppliedToSheet || saves?.rows.some((row) => row.hpChange || row.isConditionAdded || row.isAppliedToSheet)) await tx.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "session" })})`;
    return { ok: true as const, value: toEventView(created, authorViewer) };
  });
}

function buildTargetDamage(damage: number, damageDefenses: DamageDefenseNote[], tempHpChange = 0) {
  return { damage, damageDefenses, ...(tempHpChange ? { tempHpChange } : {}) };
}

export type JournalMessageDraft = { idempotencyKey: string; text: string; isForGm: boolean };

export function insertJournalMessage(sessionId: number, authorUserId: number, message: JournalMessageDraft) {
  return insertGameRollEvent(sessionId, authorUserId, {
    idempotencyKey: message.idempotencyKey,
    visibility: message.isForGm ? "GM" : "PUBLIC",
    source: "MESSAGE",
    persId: null,
    label: message.text,
    roll: EMPTY_GAME_ROLL,
    rolledAt: new Date(),
    target: null,
  });
}

/// saveRowIndex — рядок ряткидків зони: кожну істоту майстер скасовує окремо.
export async function undoRollDamage(sessionId: number, userId: number, seq: number, saveRowIndex?: number): Promise<GameSessionResult<GameRollEventView>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const reverted = await prisma.$transaction(async (tx) => {
    const result = saveRowIndex === undefined ? await revertRollDamage(tx, sessionId, seq) : await revertSaveDamage(tx, sessionId, seq, saveRowIndex);
    if (!result.ok) return result;
    const row = await tx.gameRollEvent.findUniqueOrThrow({ where: { gameSessionId_seq: { gameSessionId: sessionId, seq } }, select: EVENT_SELECT });
    return { ok: true as const, value: toEventView(row, { userId, isGm: true }) };
  });
  if (reverted.ok) await Promise.all([signalGameSession(sessionId, "session"), signalRollChanged(sessionId, seq)]);
  return reverted;
}

/// Майстер скасовує будь-який кидок: шкоду й стани повернуто, а в журналі лишається запис «Скасовано».
/// Позначка на події ставиться першим UPDATE — другий клік нічого не поверне вдруге. Зона у 3D-світі, поставлена цим кидком, зникає там само.
export async function cancelGameRoll(sessionId: number, userId: number, seq: number): Promise<GameSessionResult<GameRollEventView[]>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const author = await findRollAuthor(sessionId, userId, { source: "FREE", persId: null });
  if (!author.ok) return author;
  const heroes = await findRoomHeroes(sessionId, await listRollPersIds(sessionId, seq));
  const viewer = { userId, isGm: true };
  const cancelled = await prisma.$transaction(async (tx) => {
    const [session] = await tx.$queryRaw<{ last_event_seq: bigint }[]>`SELECT last_event_seq FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    const [claimed] = await tx.$queryRaw<{ label: string; visibility: GameRollVisibility; roll: StoredRoll }[]>`
      WITH claimed AS (
        UPDATE game_roll_event SET roll = roll || '{"isCancelled": true}'::jsonb
        WHERE game_session_id = ${sessionId} AND seq = ${seq}::bigint AND source <> 'MESSAGE'
          AND NOT (roll ? 'isCancelled') AND NOT (roll ? 'cancelsSeq') AND (visibility <> 'SELF' OR author_user_id = ${userId})
        RETURNING label, visibility, roll, author_user_id, idempotency_key
      ), ${endZones(Prisma.sql`z.roll_key = claimed.idempotency_key AND z.roll_author_id = claimed.author_user_id AND s.game_session_id = ${sessionId}`, Prisma.sql`, claimed`)}
      SELECT label, visibility, roll, (${countToldRooms(GAME_SESSION_SIGNAL_CHANNEL)}) AS zone_count FROM claimed`;
    if (!session || !claimed) return { ok: false as const, error: await findCancelFailure(tx, sessionId, seq) };
    const cancelSeq = session.last_event_seq + BigInt(1);
    await revertRollDamage(tx, sessionId, seq);
    for (const index of claimed.roll.saves?.rows.keys() ?? []) await revertSaveDamage(tx, sessionId, seq, index);
    const restoredHeroes = await revertHeroHitPoints(tx, sessionId, Number(cancelSeq), claimed.roll, heroes);
    await tx.gameSession.update({ where: { id: sessionId }, data: { lastEventSeq: cancelSeq, updatedAt: new Date() } });
    const created = await tx.gameRollEvent.create({
      data: {
        gameSessionId: sessionId,
        seq: cancelSeq,
        authorUserId: userId,
        idempotencyKey: randomUUID(),
        visibility: claimed.visibility,
        source: "FREE",
        authorName: author.value.authorName,
        persName: author.value.persName,
        persId: author.value.persId,
        label: `Скасовано: ${claimed.label}`,
        roll: { ...EMPTY_GAME_ROLL, cancelsSeq: seq, ...(restoredHeroes.length ? { restoredHeroes } : {}), ...keepHiddenRoller(claimed.roll) } as unknown as Prisma.InputJsonValue,
        total: 0,
        rolledAt: new Date(),
      },
      select: EVENT_SELECT,
    });
    const original = await tx.gameRollEvent.findUniqueOrThrow({ where: { gameSessionId_seq: { gameSessionId: sessionId, seq } }, select: EVENT_SELECT });
    return { ok: true as const, value: [toEventView(original, viewer), toEventView(created, viewer)] };
  });
  if (cancelled.ok) await Promise.all([signalGameSession(sessionId, "roll"), signalGameSession(sessionId, "session")]);
  return cancelled;
}

/// Майстер наносить шкоду, що чекала його: числа й захисти — його, типи рядків — зі збереженого кидка.
/// Рядок події замкнено до кінця транзакції: другий клік побачить, що шкоду вже нанесено.
export async function confirmRollDamage(sessionId: number, userId: number, seq: number, rawChoices: unknown): Promise<GameSessionResult<GameRollEventView[]>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const author = await findRollAuthor(sessionId, userId, { source: "FREE", persId: null });
  if (!author.ok) return author;
  const heroes = await findRoomHeroes(sessionId, await listRollPersIds(sessionId, seq));
  const viewer = { userId, isGm: true };
  const confirmed = await prisma.$transaction(async (tx) => {
    const [session] = await tx.$queryRaw<{ last_event_seq: bigint }[]>`SELECT last_event_seq FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
    const [pending] = await tx.$queryRaw<{ label: string; visibility: GameRollVisibility; roll: StoredRoll; target_creature_id: number | null; target_name: string | null }[]>`
      SELECT label, visibility, roll, target_creature_id, target_name FROM game_roll_event
      WHERE game_session_id = ${sessionId} AND seq = ${seq}::bigint AND (roll->'damageReview'->>'isPending')::boolean AND NOT (roll ? 'isCancelled')
      FOR UPDATE`;
    if (!session || !pending?.roll.damageReview) return { ok: false as const, error: "already_confirmed" as const };
    const choices = parseDamageReviewChoices(rawChoices, pending.roll.damageReview.parts.length);
    if (!choices) return { ok: false as const, error: "bad_damage" as const };
    const parts = applyDamageReviewChoices(pending.roll.damageReview.parts, choices);
    const { damage, notes } = resolveReviewedDamage(parts);
    const confirmSeq = session.last_event_seq + BigInt(1);
    const review: DamageReview = { parts, isPending: false };
    await tx.$executeRaw`UPDATE game_roll_event SET roll = jsonb_set(roll, '{damageReview}', ${JSON.stringify(review)}::jsonb) WHERE game_session_id = ${sessionId} AND seq = ${seq}::bigint`;
    const creatureId = pending.target_creature_id;
    const { tempHpChange, ...hitPoints } = creatureId !== null ? await applyReviewedCreatureDamage(tx, sessionId, creatureId, damage) : { tempHpChange: 0 };
    const heroTarget = pending.roll.heroTarget ? await applyReviewedHeroDamage(tx, sessionId, Number(confirmSeq), pending.roll.heroTarget, damage, notes, heroes) : null;
    const targetColumns = creatureId !== null ? { targetCreatureId: creatureId, targetName: pending.target_name, rollKind: "damage", ...hitPoints } : {};
    await tx.gameSession.update({ where: { id: sessionId }, data: { lastEventSeq: confirmSeq, updatedAt: new Date() } });
    const created = await tx.gameRollEvent.create({
      data: {
        gameSessionId: sessionId,
        seq: confirmSeq,
        authorUserId: userId,
        idempotencyKey: randomUUID(),
        visibility: pending.visibility,
        source: "FREE",
        authorName: author.value.authorName,
        persName: author.value.persName,
        persId: author.value.persId,
        label: `Підтверджено: ${pending.label}`,
        roll: { ...EMPTY_GAME_ROLL, bonus: damage, total: damage, confirmsSeq: seq, ...(heroTarget ? { heroTarget } : {}), ...(creatureId !== null ? { targetDamage: buildTargetDamage(damage, notes, tempHpChange) } : {}), ...keepHiddenRoller(pending.roll), ...(pending.roll.hiddenTarget ? { hiddenTarget: pending.roll.hiddenTarget } : {}) } as unknown as Prisma.InputJsonValue,
        total: damage,
        rolledAt: new Date(),
        ...targetColumns,
      },
      select: EVENT_SELECT,
    });
    const original = await tx.gameRollEvent.findUniqueOrThrow({ where: { gameSessionId_seq: { gameSessionId: sessionId, seq } }, select: EVENT_SELECT });
    return { ok: true as const, value: [toEventView(original, viewer), toEventView(created, viewer)] };
  });
  if (confirmed.ok) await Promise.all([signalGameSession(sessionId, "roll"), signalGameSession(sessionId, "session")]);
  return confirmed;
}

function isDamageAtTarget(draft: GameRollDraft): boolean {
  return draft.target?.kind === "damage" || draft.heroTarget?.kind === "damage";
}

async function listRollPersIds(sessionId: number, seq: number): Promise<number[]> {
  const event = await prisma.gameRollEvent.findUnique({ where: { gameSessionId_seq: { gameSessionId: sessionId, seq } }, select: { roll: true } });
  const roll = event?.roll as StoredRoll | undefined;
  return [...(roll?.heroTarget ? [roll.heroTarget.persId] : []), ...(roll?.saves?.rows ?? []).flatMap((row) => row.persId ?? [])];
}

async function findCancelFailure(tx: Prisma.TransactionClient, sessionId: number, seq: number): Promise<"not_found" | "already_cancelled"> {
  const event = await tx.gameRollEvent.findUnique({ where: { gameSessionId_seq: { gameSessionId: sessionId, seq } }, select: { roll: true } });
  return (event?.roll as StoredRoll | undefined)?.isCancelled ? "already_cancelled" : "not_found";
}

type RollAuthor = { authorName: string; isGm: boolean; sceneId: number | null; isScenePrivate: boolean; persId: number | null; persName: string | null };

/// Повтор записаного кидка впізнаємо до всіх заборон: між спробами майстер міг забрати істоту, видалити її чи закрити кімнату.
async function findSentRoll(sessionId: number, userId: number, idempotencyKey: string): Promise<GameRollEventView | null> {
  const [event, member] = await Promise.all([
    prisma.gameRollEvent.findUnique({ where: { gameSessionId_authorUserId_idempotencyKey: { gameSessionId: sessionId, authorUserId: userId, idempotencyKey } }, select: EVENT_SELECT }),
    prisma.gameSessionMember.findUnique({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, select: { role: true } }),
  ]);
  return event && member ? toEventView(event, { userId, isGm: member.role === "GM" }) : null;
}

/// isScenePrivate — сцену бачить лише майстер: кидок по її істотах не показує гравцям їхніх назв.
async function findRollAuthor(sessionId: number, userId: number, draft: Pick<GameRollDraft, "source" | "persId">): Promise<GameSessionResult<RollAuthor>> {
  const member = await prisma.gameSessionMember.findUnique({
    where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } },
    select: {
      role: true, persId: true, openSceneId: true, pers: { select: { name: true } }, user: { select: { id: true, displayName: true, name: true } },
      gameSession: { select: { activeSceneId: true, members: { where: { heroSlot: 0, role: { not: "GM" } }, select: { openSceneId: true } } } },
    },
  });
  if (!member) return { ok: false, error: "forbidden" };
  const isGm = member.role === "GM";
  const { activeSceneId, members: players } = member.gameSession;
  const sceneId = findViewedSceneId({ activeSceneId, openSceneId: member.openSceneId });
  const isScenePrivate = isGm && sceneId !== activeSceneId && !players.some((player) => player.openSceneId === sceneId);
  const author = { authorName: buildMemberName(member.user), isGm, sceneId, isScenePrivate };
  const persId = draft.source === "CHARACTER" && draft.persId !== null ? draft.persId : member.persId;
  if (persId === null) return { ok: true, value: { ...author, persId: null, persName: null } };
  if (persId === member.persId) return { ok: true, value: { ...author, persId, persName: member.pers?.name ?? null } };
  if (!(await isBindablePers(persId, userId))) return { ok: false, error: "bad_pers" };
  const pers = await prisma.pers.findUnique({ where: { persId }, select: { name: true } });
  return { ok: true, value: { ...author, persId, persName: pers?.name ?? null } };
}

/// Кидки й чари зі статблоку (без листа) по істоті, герою чи зоні — справа майстра; гравець бʼє своїм персонажем або істотою, якою керує.
function isGmOnlyRoll(draft: GameRollDraft): boolean {
  return draft.source === "FREE" && Boolean(draft.target || draft.heroTarget || draft.saves || isBareCast(draft));
}

/// Гравець називає нападником лише свого героя чи істоту, якою керує. Чужий номер відпадає до запису й мовчки: інакше відповідь видає, чи є така істота.
async function dropForeignRoller(sessionId: number, userId: number, draft: GameRollDraft): Promise<GameRollDraft> {
  const { worldCue } = draft.roll;
  const [isOwnCreature, ownHeroes] = await Promise.all([
    draft.fromCreatureId != null && findCreatureCommand(sessionId, userId, draft.fromCreatureId).then(({ ok }) => ok),
    worldCue?.from ? prisma.gameSessionMember.findMany({ where: { gameSessionId: sessionId, userId }, select: { id: true } }) : [],
  ]);
  const fromCreatureId = isOwnCreature ? draft.fromCreatureId : null;
  const ownKeys = [...ownHeroes.map(({ id }) => `hero:${id}`), ...(fromCreatureId ? [`creature:${fromCreatureId}`] : [])];
  if (!worldCue?.from || ownKeys.includes(worldCue.from)) return { ...draft, fromCreatureId };
  return { ...draft, fromCreatureId, roll: { ...draft.roll, worldCue: { ...worldCue, from: null } } };
}

/// Видимість береться на мить кидка: істота, що з’явилася згодом, не розкриває давніх ударів.
async function findRollerCreature(tx: Prisma.TransactionClient, sessionId: number, creatureId: number) {
  const creature = await tx.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId }, select: { id: true, creatureKey: true, ruleset: true, customName: true, conditions: true, controller: { select: { userId: true } } } });
  if (!creature) return null;
  const hidden = findHiddenCreature(creature);
  if (!hidden) return { id: creature.id, isHidden: false };
  const name = creature.customName ?? (await findRoomCreature(creature.creatureKey, creature.ruleset))?.name;
  return { id: creature.id, isHidden: true, ...hidden, ...(name ? { name } : {}) };
}

function keepHiddenRoller({ fromCreature }: StoredRoll): Pick<StoredRoll, "hiddenRoller"> {
  if (!fromCreature?.isHidden) return {};
  const { ownerUserId, name } = fromCreature;
  return { hiddenRoller: { ...(ownerUserId === undefined ? {} : { ownerUserId }), ...(name ? { name } : {}) } };
}

/// Герой, що вийшов із кімнати, поки кидок чекав у черзі, — кидок лишається без цілі.
function buildHeroTarget(target: GameRollHeroTargetDraft, hero: RoomHero | undefined, roll: GameRoll): StoredHeroTarget | null {
  if (!hero) return null;
  if (target.kind !== "attack") return { ...target, name: hero.name };
  return { ...target, name: hero.name, armorClass: hero.armorClass, isHit: findAttackHit(roll, roll.total, hero.armorClass) };
}
