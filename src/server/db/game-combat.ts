import { parseCampaignHouseRules } from "@/rules/house-rules";
import type { Prisma } from "@prisma/client";
import { loadRoomCreatures } from "@/server/db/room-creatures";
import { calculateFinalInitiative } from "@/lib/logic/bonus-calculator";
import { prisma } from "@/lib/prisma";
import {
  clampInitiative,
  findCombatOrder,
  findCreatureInitiativeBonus,
  findCurrentCombatantId,
  findTurnIndex,
  isHeroAtScene,
  moveTurn,
  rollInitiative,
  type CombatantRow,
  type CombatPick,
  type CombatPresence,
  type CombatState,
} from "@/rules/game-combat";
import { findHeroSceneId, findViewedSceneId } from "@/rules/game-scenes";
import { findActiveGmSession, findMembership, IN_ACTIVE_PARTY, signalGameSession, type GameSessionFailure, type GameSessionResult } from "@/server/db/game-sessions";
import type { PersWithRelations } from "@/server/db/pers-actions";
import { PERS_SHEET_INCLUDE } from "@/server/db/pers-sheet-include";

/// Бій без жодної сцени: істот на мапі немає.
const NO_SCENE = 0;

type Transaction = Prisma.TransactionClient;
type NewCombatant = Pick<CombatantRow, "persId" | "gameMapCreatureId" | "initiative" | "initiativeBonus">;

const fail = (error: GameSessionFailure) => ({ ok: false as const, error });
const succeed = <T,>(value: T) => ({ ok: true as const, value });

export async function startCombat(sessionId: number, userId: number, pick: CombatPick = null): Promise<GameSessionResult<{ combatantCount: number }>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const sceneId = findViewedSceneId({ activeSceneId: gm.value.gameSession.activeSceneId, openSceneId: gm.value.openSceneId });
  const newcomers = await rollNewCombatants(sessionId, sceneId, { persIds: new Set(), creatureIds: new Set() }, pick);
  if (newcomers.length === 0) return fail("no_combatants");
  const started = await prisma.$transaction(async (tx) => {
    const state = await lockCombatState(tx, sessionId);
    if (state.round !== null) return fail("combat_active");
    await tx.gameCombatant.createMany({ data: newcomers.map((newcomer) => ({ ...newcomer, gameSessionId: sessionId })) });
    const order = await readCombatOrder(tx, sessionId, sceneId);
    await tx.gameSession.update({ where: { id: sessionId }, data: { combatRound: 1, combatTurn: 0, combatSceneId: sceneId, combatCurrentCombatantId: order[0]?.id ?? null } });
    return succeed({ combatantCount: order.length });
  });
  if (started.ok) await signalGameSession(sessionId, "session");
  return started;
}

export async function endCombat(sessionId: number, userId: number): Promise<GameSessionResult<{ rounds: number }>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const ended = await prisma.$transaction(async (tx) => {
    const state = await lockCombatState(tx, sessionId);
    if (state.round === null) return fail("no_combat");
    await tx.gameSession.update({ where: { id: sessionId }, data: { combatRound: null, combatTurn: null, combatCurrentCombatantId: null, combatSceneId: null } });
    await removeCombatants(tx, sessionId, state.sceneId, state.round);
    return succeed({ rounds: state.round });
  });
  if (ended.ok) await signalGameSession(sessionId, "session");
  return ended;
}

/// Після бою зони 3D-сцени живуть далі за годинником: пройдені раунди стають секундами. Час — із застосунку: адаптер читає й пише timestamptz без зони сеансу, тож now() бази розійшовся б із ним.
const removeCombatants = (tx: Transaction, sessionId: number, sceneId: number | null, round: number) => tx.$executeRaw`
  WITH gone AS (DELETE FROM game_combatant WHERE game_session_id = ${sessionId})
  UPDATE game_world_zone z SET started_round = NULL, started_at = ${new Date()}::timestamptz - GREATEST(0, ${round}::int - COALESCE(z.started_round, 1)) * interval '6 seconds'
  FROM game_world w WHERE w.world_id = z.world_id AND w.game_scene_id = ${sceneId}`;

export async function advanceCombatTurn(sessionId: number, userId: number, step: 1 | -1): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const advanced = await prisma.$transaction(async (tx) => {
    const state = await lockCombatState(tx, sessionId);
    if (state.round === null) return fail("no_combat");
    return moveCombatTurn(tx, sessionId, { ...state, round: state.round }, step);
  });
  if (advanced.ok) await signalGameSession(sessionId, "session");
  return advanced;
}

/// combatantId — чий хід бачив гравець: подвійний тап чи хід, який майстер уже передав, не пропустять наступного.
export async function endOwnCombatTurn(sessionId: number, userId: number, combatantId: number): Promise<GameSessionResult<null>> {
  const member = await findMembership(sessionId, userId);
  if (!member) return fail("not_found");
  if (member.gameSession.archivedAt) return fail("archived");
  const ended = await prisma.$transaction(async (tx) => {
    const state = await lockCombatState(tx, sessionId);
    if (state.round === null) return fail("no_combat");
    if (findCurrentCombatantId(await readCombatOrder(tx, sessionId, state.sceneId), state) !== combatantId) return fail("turn_moved");
    const current = await tx.gameCombatant.findFirst({ where: { id: combatantId, gameSessionId: sessionId }, select: { persId: true } });
    if (!current?.persId || !(await tx.gameSessionMember.count({ where: { gameSessionId: sessionId, userId, persId: current.persId } }))) return fail("forbidden");
    return moveCombatTurn(tx, sessionId, { ...state, round: state.round }, 1);
  });
  if (ended.ok) await signalGameSession(sessionId, "session");
  return ended;
}

async function moveCombatTurn(tx: Transaction, sessionId: number, state: CombatState & { round: number }, step: 1 | -1): Promise<GameSessionResult<null>> {
  const order = await readCombatOrder(tx, sessionId, state.sceneId);
  if (order.length === 0) return fail("no_combatants");
  const index = findTurnIndex(order.map((row) => row.id), state.currentCombatantId, state.turn ?? 0);
  const next = moveTurn({ round: state.round, index }, order.length, step);
  await tx.gameSession.update({ where: { id: sessionId }, data: { combatRound: next.round, combatTurn: next.index, combatCurrentCombatantId: order[next.index].id } });
  return succeed(null);
}

export async function setCombatantInitiative(sessionId: number, userId: number, combatantId: number, initiative: number): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const edited = await prisma.$transaction(async (tx) => {
    const state = await lockCombatState(tx, sessionId);
    if (state.round === null) return fail("no_combat");
    const updated = await tx.gameCombatant.updateMany({ where: { id: combatantId, gameSessionId: sessionId }, data: { initiative } });
    if (!updated.count) return fail("combatant_gone");
    await keepTurnOnCurrentCombatant(tx, sessionId, state);
    return succeed(null);
  });
  if (edited.ok) await signalGameSession(sessionId, "session");
  return edited;
}

export async function removeCombatant(sessionId: number, userId: number, combatantId: number): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const removed = await prisma.$transaction(async (tx) => {
    const state = await lockCombatState(tx, sessionId);
    if (state.round === null) return fail("no_combat");
    if (!await removeQueuedCombatants(tx, sessionId, { ...state, round: state.round }, [combatantId])) return fail("combatant_gone");
    return succeed(null);
  });
  if (removed.ok) await signalGameSession(sessionId, "session");
  return removed;
}

export async function removeDefeatedCombatants(tx: Transaction, sessionId: number) {
  const session = await tx.gameSession.findUnique({ where: { id: sessionId }, select: { combatRound: true, houseRules: true } });
  if (session?.combatRound == null || !parseCampaignHouseRules(session.houseRules).isDefeatedAutoRemoved) return;
  const state = await lockCombatState(tx, sessionId);
  if (state.round === null) return;
  const defeated = await tx.gameCombatant.findMany({
    where: { gameSessionId: sessionId, gameMapCreature: { hpCurrent: { lte: 0 }, isAlly: false, controllerMemberId: null } },
    select: { id: true },
  });
  if (defeated.length) await removeQueuedCombatants(tx, sessionId, { ...state, round: state.round }, defeated.map((row) => row.id));
}

async function removeQueuedCombatants(tx: Transaction, sessionId: number, state: CombatState & { round: number }, ids: number[]) {
  const order = await readCombatOrder(tx, sessionId, state.sceneId);
  const deleted = await tx.gameCombatant.deleteMany({ where: { id: { in: ids }, gameSessionId: sessionId } });
  if (!deleted.count) return false;
  await passTurnToRemaining(tx, sessionId, state, order, (id) => !ids.includes(id));
  return true;
}

async function passTurnToRemaining(tx: Transaction, sessionId: number, state: CombatState & { round: number }, order: CombatantRow[], isLeft: (id: number) => boolean) {
  const index = findTurnIndex(order.map((row) => row.id), state.currentCombatantId, state.turn ?? 0);
  const remaining = order.filter((row) => isLeft(row.id));
  const nearest = order.slice(index).find((row) => isLeft(row.id));
  const next = nearest ?? remaining[0];
  const wraps = !nearest && next !== undefined;
  await tx.gameSession.update({ where: { id: sessionId }, data: {
    combatRound: state.round + Number(wraps),
    combatTurn: next ? remaining.findIndex((row) => row.id === next.id) : 0,
    combatCurrentCombatantId: next?.id ?? null,
  } });
}

export async function addMissingCombatants(sessionId: number, userId: number, pick: CombatPick = null): Promise<GameSessionResult<{ addedCount: number }>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const [known, session] = await Promise.all([
    prisma.gameCombatant.findMany({ where: { gameSessionId: sessionId }, select: { persId: true, gameMapCreatureId: true } }),
    prisma.gameSession.findUnique({ where: { id: sessionId }, select: { combatSceneId: true, activeSceneId: true } }),
  ]);
  const newcomers = await rollNewCombatants(sessionId, session?.combatSceneId ?? session?.activeSceneId ?? null, collectKnownPresence(known), pick);
  const added = await prisma.$transaction(async (tx) => {
    const state = await lockCombatState(tx, sessionId);
    if (state.round === null) return fail("no_combat");
    const { count } = await tx.gameCombatant.createMany({ data: newcomers.map((newcomer) => ({ ...newcomer, gameSessionId: sessionId })), skipDuplicates: true });
    await keepTurnOnCurrentCombatant(tx, sessionId, state);
    return succeed({ addedCount: count });
  });
  if (added.ok && added.value.addedCount > 0) await signalGameSession(sessionId, "session");
  return added;
}

/// Кидок ініціативи з листа під час бою стає в чергу сам; повторний кидок її замінює. Герой поза боєм нічого не змінює.
export async function takeRolledInitiative(tx: Transaction, sessionId: number, persId: number, total: number): Promise<boolean> {
  const state = await lockCombatState(tx, sessionId);
  if (state.round === null) return false;
  const updated = await tx.gameCombatant.updateMany({ where: { gameSessionId: sessionId, persId }, data: { initiative: clampInitiative(total) } });
  if (!updated.count) return false;
  await keepTurnOnCurrentCombatant(tx, sessionId, state);
  return true;
}

async function lockCombatState(tx: Transaction, sessionId: number): Promise<CombatState> {
  const [row] = await tx.$queryRaw<{ combat_round: number | null; combat_turn: number | null; combat_current_combatant_id: number | null; combat_scene_id: number | null }[]>`
    SELECT combat_round, combat_turn, combat_current_combatant_id, COALESCE(combat_scene_id, active_scene_id) AS combat_scene_id FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
  return { round: row?.combat_round ?? null, turn: row?.combat_turn ?? null, currentCombatantId: row?.combat_current_combatant_id ?? null, sceneId: row?.combat_scene_id ?? null };
}

async function readCombatOrder(tx: Transaction, sessionId: number, sceneId: number | null): Promise<CombatantRow[]> {
  const [rows, members, creatures] = await Promise.all([
    tx.gameCombatant.findMany({ where: { gameSessionId: sessionId } }),
    tx.gameSessionMember.findMany({ where: { gameSessionId: sessionId, persId: { not: null }, ...IN_ACTIVE_PARTY }, select: { persId: true } }),
    tx.gameMapCreature.findMany({ where: { gameSessionId: sessionId, gameSceneId: sceneId ?? NO_SCENE, tokenX: { not: null } }, select: { id: true } }),
  ]);
  const presence: CombatPresence = {
    persIds: new Set(members.flatMap((member) => (member.persId === null ? [] : [member.persId]))),
    creatureIds: new Set(creatures.map((creature) => creature.id)),
  };
  return findCombatOrder(rows, presence);
}

async function keepTurnOnCurrentCombatant(tx: Transaction, sessionId: number, state: CombatState): Promise<void> {
  const order = await readCombatOrder(tx, sessionId, state.sceneId);
  const index = findTurnIndex(order.map((row) => row.id), state.currentCombatantId, state.turn ?? 0);
  await tx.gameSession.update({ where: { id: sessionId }, data: { combatTurn: index, combatCurrentCombatantId: order[index]?.id ?? null } });
}

/// Істота, прибрана з мапи у свій хід, передає його наступному; якщо вона ходила останньою, починається новий раунд.
export async function removeKeepingTurn<Removed>(tx: Transaction, sessionId: number, remove: () => Promise<Removed>): Promise<Removed> {
  const state = await lockCombatState(tx, sessionId);
  if (state.round === null) return remove();
  const before = await readCombatOrder(tx, sessionId, state.sceneId);
  const removed = await remove();
  const left = new Set((await readCombatOrder(tx, sessionId, state.sceneId)).map((row) => row.id));
  await passTurnToRemaining(tx, sessionId, { ...state, round: state.round }, before, (id) => left.has(id));
  return removed;
}

function collectKnownPresence(known: { persId: number | null; gameMapCreatureId: number | null }[]): CombatPresence {
  return {
    persIds: new Set(known.flatMap((row) => (row.persId === null ? [] : [row.persId]))),
    creatureIds: new Set(known.flatMap((row) => (row.gameMapCreatureId === null ? [] : [row.gameMapCreatureId]))),
  };
}

async function rollNewCombatants(sessionId: number, sceneId: number | null, known: CombatPresence, pick: CombatPick): Promise<NewCombatant[]> {
  const [persIds, creatures, session] = await Promise.all([
    listCombatHeroes(sessionId, sceneId, pick),
    prisma.gameMapCreature.findMany({ where: { gameSessionId: sessionId, gameSceneId: sceneId ?? NO_SCENE, tokenX: { not: null } }, select: { id: true, creatureKey: true, ruleset: true, isAlly: true, controllerMemberId: true, hpCurrent: true } }),
    prisma.gameSession.findUnique({ where: { id: sessionId }, select: { houseRules: true } }),
  ]);
  const newPersIds = persIds.filter((persId) => !known.persIds.has(persId));
  const removeDefeated = parseCampaignHouseRules(session?.houseRules).isDefeatedAutoRemoved;
  const eligibleCreatures = removeDefeated ? creatures.filter((row) => row.isAlly || row.controllerMemberId !== null || row.hpCurrent === null || row.hpCurrent > 0) : creatures;
  const pickedCreatures = eligibleCreatures.filter((creature) => !known.creatureIds.has(creature.id) && (pick === null || pick.creatureIds.includes(creature.id)));
  const [heroes, findCreature] = await Promise.all([listHeroesAwaitingRoll(newPersIds), loadRoomCreatures(pickedCreatures)]);
  const monsters = pickedCreatures
    .map((creature) => {
      const initiativeBonus = findCreatureInitiativeBonus(findCreature(creature.creatureKey, creature.ruleset)?.dexterity);
      return { persId: null, gameMapCreatureId: creature.id, initiative: rollInitiative(initiativeBonus), initiativeBonus };
    });
  return [...heroes, ...monsters];
}

/// Вибраних на мапі героїв беремо звідусіль; без вибору — лише тих, хто на сцені бою.
async function listCombatHeroes(sessionId: number, sceneId: number | null, pick: CombatPick): Promise<number[]> {
  const [heroes, session] = await Promise.all([
    prisma.gameSessionMember.findMany({
      where: { gameSessionId: sessionId, persId: { not: null }, ...IN_ACTIVE_PARTY },
      select: { userId: true, role: true, persId: true, sceneTokens: { select: { sceneId: true } } },
    }),
    prisma.gameSession.findUnique({ where: { id: sessionId }, select: { activeSceneId: true, members: { where: { heroSlot: 0 }, select: { userId: true, openSceneId: true } } } }),
  ]);
  const openSceneIds = new Map(session?.members.map((owner) => [owner.userId, owner.openSceneId]));
  return heroes.flatMap(({ persId, userId, role, sceneTokens }) => {
    if (persId === null) return [];
    if (pick) return pick.persIds.includes(persId) ? [persId] : [];
    const hero = { hasToken: sceneTokens.some((token) => token.sceneId === sceneId), sceneId: findHeroSceneId({ role, openSceneId: openSceneIds.get(userId) ?? null }, session?.activeSceneId ?? null) };
    return isHeroAtScene(hero, sceneId) ? [persId] : [];
  });
}

/// Гравці кидають ініціативу самі; бонус зберігаємо лише для рівності кидків.
async function listHeroesAwaitingRoll(persIds: number[]): Promise<NewCombatant[]> {
  if (persIds.length === 0) return [];
  const persons: PersWithRelations[] = await prisma.pers.findMany({ where: { persId: { in: persIds } }, include: PERS_SHEET_INCLUDE });
  return persons.map((pers) => ({ persId: pers.persId, gameMapCreatureId: null, initiative: null, initiativeBonus: calculateFinalInitiative(pers) }));
}
