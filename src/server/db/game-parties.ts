import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findActiveGmSession, GAME_SESSION_LIMITS, normalizeSessionName, signalGameSession, type GameSessionFailure, type GameSessionResult } from "@/server/db/game-sessions";

type Transaction = Prisma.TransactionClient;
type PartyState = { activePartyId: number | null; isInCombat: boolean };

const FIRST_PARTY_NAME = "Партія 1";

const fail = (error: GameSessionFailure) => ({ ok: false as const, error });
const succeed = <T,>(value: T) => ({ ok: true as const, value });

/// Нова партія одразу активна: хто приєднається за запрошенням зараз, потрапить у неї.
export async function createGameParty(sessionId: number, userId: number, rawName: unknown): Promise<GameSessionResult<null>> {
  const name = normalizeSessionName(rawName);
  if (!name) return fail("bad_name");
  return changeParties(sessionId, userId, async (tx, { isInCombat }) => {
    if (isInCombat) return fail("scene_in_combat");
    const partyCount = await tx.gameParty.count({ where: { sessionId } });
    if (partyCount >= GAME_SESSION_LIMITS.parties) return fail("party_limit");
    if (partyCount === 0) await gatherCurrentPlayers(tx, sessionId);
    const party = await tx.gameParty.create({ data: { sessionId, name } });
    await tx.gameSession.update({ where: { id: sessionId }, data: { activePartyId: party.id } });
    return succeed(null);
  });
}

async function gatherCurrentPlayers(tx: Transaction, sessionId: number) {
  const players = { gameSessionId: sessionId, role: "PLAYER" };
  if ((await tx.gameSessionMember.count({ where: players })) === 0) return;
  const party = await tx.gameParty.create({ data: { sessionId, name: FIRST_PARTY_NAME } });
  await tx.gameSessionMember.updateMany({ where: players, data: { partyId: party.id } });
}

export async function renameGameParty(sessionId: number, userId: number, partyId: number, rawName: unknown): Promise<GameSessionResult<null>> {
  const name = normalizeSessionName(rawName);
  if (!name) return fail("bad_name");
  return changeParties(sessionId, userId, async (tx) => {
    const renamed = await tx.gameParty.updateMany({ where: { id: partyId, sessionId }, data: { name } });
    return renamed.count ? succeed(null) : fail("bad_party");
  });
}

export async function activateGameParty(sessionId: number, userId: number, partyId: number): Promise<GameSessionResult<null>> {
  return changeParties(sessionId, userId, async (tx, { isInCombat }) => {
    if (isInCombat) return fail("scene_in_combat");
    if (!(await isPartyInRoom(tx, sessionId, partyId))) return fail("bad_party");
    await tx.gameSession.update({ where: { id: sessionId }, data: { activePartyId: partyId } });
    return succeed(null);
  });
}

/// Гравці видаленої партії переходять в активну; видалили активну — далі грає найстарша з решти.
export async function deleteGameParty(sessionId: number, userId: number, partyId: number): Promise<GameSessionResult<null>> {
  return changeParties(sessionId, userId, async (tx, { activePartyId, isInCombat }) => {
    if (!(await isPartyInRoom(tx, sessionId, partyId))) return fail("bad_party");
    if (partyId === activePartyId && isInCombat) return fail("scene_in_combat");
    const oldestOther = await tx.gameParty.findFirst({ where: { sessionId, id: { not: partyId } }, orderBy: { id: "asc" }, select: { id: true } });
    const nextPartyId = partyId === activePartyId ? (oldestOther?.id ?? null) : activePartyId;
    await tx.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, partyId }, data: { partyId: nextPartyId } });
    await tx.gameSession.update({ where: { id: sessionId }, data: { activePartyId: nextPartyId } });
    await tx.gameParty.delete({ where: { id: partyId } });
    return succeed(null);
  });
}

export async function assignHeroToParty(sessionId: number, userId: number, heroId: number, partyId: number | null): Promise<GameSessionResult<null>> {
  return changeParties(sessionId, userId, async (tx) => {
    if (partyId !== null && !(await isPartyInRoom(tx, sessionId, partyId))) return fail("bad_party");
    const assigned = await tx.gameSessionMember.updateMany({ where: { id: heroId, gameSessionId: sessionId }, data: { partyId } });
    return assigned.count ? succeed(null) : fail("bad_pers");
  });
}

async function changeParties(sessionId: number, userId: number, change: (tx: Transaction, state: PartyState) => Promise<GameSessionResult<null>>): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const changed = await prisma.$transaction(async (tx) => change(tx, await lockPartyState(tx, sessionId)));
  if (changed.ok) await signalGameSession(sessionId, "members");
  return changed;
}

async function lockPartyState(tx: Transaction, sessionId: number): Promise<PartyState> {
  const [row] = await tx.$queryRaw<{ active_party_id: number | null; combat_round: number | null }[]>`
    SELECT active_party_id, combat_round FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
  return { activePartyId: row?.active_party_id ?? null, isInCombat: row?.combat_round != null };
}

async function isPartyInRoom(tx: Transaction, sessionId: number, partyId: number): Promise<boolean> {
  return (await tx.gameParty.count({ where: { id: partyId, sessionId } })) > 0;
}
