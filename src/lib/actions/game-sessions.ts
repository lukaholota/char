"use server";

import { captureServerPostHogEvent } from "@/lib/monitoring/posthog-server";
import { OFF_MAP_REACH, parseTokenPosition } from "@/rules/game-map";
import { parseFloorId } from "@/rules/game-floors";
import { parseMapTokenMoves, parsePositionMoves } from "@/rules/map-group";
import { parseTokenTransform } from "@/rules/token-transform";
import { parseCreatureResourceChange } from "@/rules/game-creature-resources";
import { saveCreatureResourceChange } from "@/server/db/game-creature-resources";
import { parseHitPointChange } from "@/rules/creature-hit-points";
import { parseCombatPick, parseInitiative, parseTurnStep } from "@/rules/game-combat";
import { MAP_LIBRARY } from "@/lib/refs/map-library-catalog";
import { OBJECT_LIBRARY } from "@/lib/refs/object-library-catalog";
import { parseCreatureTokenSize, parseCustomName, parseNewMapCreatures, parseTokenNameMode } from "@/rules/game-map-creatures";
import { parseTokenConditionChange } from "@/rules/token-conditions";
import { parseSummonRequest } from "@/rules/summon-spells";
import { isId, rejectBadInput, runAsUser, tooFast } from "@/server/game-sessions/game-action";
import { activateGameScene, deleteGameScene, moveGameToken, moveMapTokens, openGameScene, placeHeroesOnScene, transformHeroToken } from "@/server/db/game-scenes";
import { changeCreatureConditions, changeHeroConditions, clearBlessedMarks, markBlessedTargets } from "@/server/db/game-conditions";
import { parseRollTargets } from "@/rules/map-target-picks";
import { cancelGameRoll, confirmRollDamage, insertJournalMessage, undoRollDamage } from "@/server/db/game-roll-events";
import { parseJournalMessage } from "@/rules/game-roll";
import { tryTakeRollSlot, tryTakeTokenMoveSlot } from "@/server/game-sessions/game-session-limits";
import { MAX_SAVE_TARGETS } from "@/rules/game-roll-saves";
import { copyGameSession, copySceneToCampaign, listScenesOfOtherCampaigns } from "@/server/db/game-campaign-copy";
import { createWorldFromFlatScene, pullFlatScene, describeFlatScene } from "@/server/db/game-world-from-scene";
import { parseFlatRequest } from "@/rules/world3d/flat-scene/parse-choice";
import { activateGameParty, assignHeroToParty, createGameParty, deleteGameParty, renameGameParty } from "@/server/db/game-parties";
import { addMissingCombatants, advanceCombatTurn, endCombat, endOwnCombatTurn, removeCombatant, setCombatantInitiative, startCombat } from "@/server/db/game-combat";
import { parseCreatureEdit } from "@/lib/logic/creature-edit";
import { editCreatureStatblock } from "@/server/db/creature-edit";
import { addMapCreatures, changeMapCreatureHitPoints, duplicateMapCreature, moveMapCreature, removeMapCreatures, renameMapCreature, setCreatureNameMode, setMapCreatureController, setMapCreatureCutout, setMapCreatureNameHidden, setMapCreatureSize, summonMapCreature, transformMapCreature } from "@/server/db/game-map-creatures";
import {
  bindMemberPers,
  GAME_SESSION_LIMITS,
  createGameSession,
  joinGameSessionByToken,
  leaveGameSession,
  listBindablePers,
  removeGameSessionMember,
  renameGameSession,
  saveGameSessionHouseRules,
  rotateInviteToken,
  setGameSessionArchived,
  setRoomHeroCutout,
  toggleRoomHero,
} from "@/server/db/game-sessions";

export async function createGameSessionAction(name: string) {
  const result = await runAsUser((userId) => createGameSession(userId, name));
  if (result.ok) captureServerPostHogEvent("game_session_created", {});
  return result;
}

export async function saveGameSessionHouseRulesAction(sessionId: number, rules: unknown) {
  return runAsUser(async (userId) => (isId(sessionId) ? saveGameSessionHouseRules(sessionId, userId, rules) : rejectBadInput));
}

export async function renameGameSessionAction(sessionId: number, name: string) {
  return runAsUser(async (userId) => (isId(sessionId) ? renameGameSession(sessionId, userId, name) : rejectBadInput));
}

export async function setGameSessionArchivedAction(sessionId: number, isArchived: boolean) {
  return runAsUser(async (userId) => (isId(sessionId) ? setGameSessionArchived(sessionId, userId, isArchived === true) : rejectBadInput));
}

export async function rotateInviteTokenAction(sessionId: number) {
  return runAsUser(async (userId) => (isId(sessionId) ? rotateInviteToken(sessionId, userId) : rejectBadInput));
}

export async function joinGameSessionAction(token: string) {
  const result = await runAsUser(async (userId) => (typeof token === "string" ? joinGameSessionByToken(token, userId) : rejectBadInput));
  if (result.ok) captureServerPostHogEvent("game_session_joined", {});
  return result;
}

export async function leaveGameSessionAction(sessionId: number) {
  return runAsUser(async (userId) => (isId(sessionId) ? leaveGameSession(sessionId, userId) : rejectBadInput));
}

export async function removeGameSessionMemberAction(sessionId: number, memberUserId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(memberUserId) ? removeGameSessionMember(sessionId, userId, memberUserId) : rejectBadInput));
}

export async function bindGameSessionPersAction(sessionId: number, persId: number | null) {
  return runAsUser(async (userId) => (isId(sessionId) && (persId === null || isId(persId)) ? bindMemberPers(sessionId, userId, persId) : rejectBadInput));
}

export async function toggleRoomHeroAction(sessionId: number, persId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(persId) ? toggleRoomHero(sessionId, userId, persId) : rejectBadInput));
}

export async function setRoomHeroCutoutAction(sessionId: number, heroId: number, isCutout: unknown) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(heroId) && typeof isCutout === "boolean" ? setRoomHeroCutout(sessionId, userId, heroId, isCutout) : rejectBadInput));
}

export async function createGamePartyAction(sessionId: number, name: string) {
  return runAsUser(async (userId) => (isId(sessionId) ? createGameParty(sessionId, userId, name) : rejectBadInput));
}

export async function renameGamePartyAction(sessionId: number, partyId: number, name: string) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(partyId) ? renameGameParty(sessionId, userId, partyId, name) : rejectBadInput));
}

export async function activateGamePartyAction(sessionId: number, partyId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(partyId) ? activateGameParty(sessionId, userId, partyId) : rejectBadInput));
}

export async function deleteGamePartyAction(sessionId: number, partyId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(partyId) ? deleteGameParty(sessionId, userId, partyId) : rejectBadInput));
}

export async function assignHeroToPartyAction(sessionId: number, heroId: number, partyId: number | null) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(heroId) && (partyId === null || isId(partyId)) ? assignHeroToParty(sessionId, userId, heroId, partyId) : rejectBadInput));
}

export async function copyGameSessionAction(sessionId: number) {
  return runAsUser(async (userId) => (isId(sessionId) ? copyGameSession(sessionId, userId) : rejectBadInput));
}

export async function listScenesOfOtherCampaignsAction(sessionId: number) {
  return runAsUser(async (userId) => (isId(sessionId) ? listScenesOfOtherCampaigns(sessionId, userId) : rejectBadInput));
}

export async function copySceneToCampaignAction(sessionId: number, sourceSceneId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(sourceSceneId) ? copySceneToCampaign(sessionId, userId, sourceSceneId) : rejectBadInput));
}

export async function describeFlatSceneAction(sessionId: number, sceneId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(sceneId) ? describeFlatScene(sessionId, userId, sceneId) : rejectBadInput));
}

export async function createWorldFromFlatSceneAction(sessionId: number, sceneId: number, rawRequest: unknown) {
  const request = parseFlatRequest(rawRequest);
  return runAsUser(async (userId) => (isId(sessionId) && isId(sceneId) && request ? createWorldFromFlatScene(sessionId, userId, sceneId, request) : rejectBadInput));
}

export async function pullFlatSceneAction(sessionId: number, worldSceneId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(worldSceneId) ? pullFlatScene(sessionId, userId, worldSceneId) : rejectBadInput));
}

export async function listMapLibraryAction() {
  return runAsUser(async () => ({ ok: true as const, value: MAP_LIBRARY }));
}

export async function listObjectLibraryAction() {
  return runAsUser(async () => ({ ok: true as const, value: OBJECT_LIBRARY }));
}

export async function openGameSceneAction(sessionId: number, sceneId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(sceneId) ? openGameScene(sessionId, userId, sceneId) : rejectBadInput));
}

export async function activateGameSceneAction(sessionId: number, sceneId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(sceneId) ? activateGameScene(sessionId, userId, sceneId) : rejectBadInput));
}

export async function deleteGameSceneAction(sessionId: number, sceneId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(sceneId) ? deleteGameScene(sessionId, userId, sceneId) : rejectBadInput));
}

export async function moveGameTokenAction(sessionId: number, sceneId: number, heroId: number, rawPosition: unknown, rawFloor?: unknown) {
  const position = rawPosition === null ? null : parseTokenPosition(rawPosition, OFF_MAP_REACH);
  const floor = rawFloor === undefined ? undefined : parseFloorId(rawFloor);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(sceneId) || !isId(heroId) || (rawPosition !== null && !position) || (rawFloor !== undefined && floor === undefined)) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return { ok: false as const, error: "too_fast" as const };
    return moveGameToken(sessionId, userId, sceneId, heroId, position, floor);
  });
}

export async function moveMapTokensAction(sessionId: number, sceneId: number, rawMoves: unknown) {
  const moves = parseMapTokenMoves(rawMoves);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(sceneId) || !moves || moves.heroes.length + moves.creatures.length === 0) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return tooFast;
    return moveMapTokens(sessionId, userId, sceneId, moves);
  });
}

export async function placeHeroesOnSceneAction(sessionId: number, sceneId: number, rawPlaced: unknown, rawFloor: unknown) {
  const placed = parsePositionMoves(rawPlaced);
  const floor = parseFloorId(rawFloor);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(sceneId) || !placed?.length || floor === undefined) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return tooFast;
    return placeHeroesOnScene(sessionId, userId, sceneId, placed, floor);
  });
}

export async function transformHeroTokenAction(sessionId: number, sceneId: number, heroId: number, rawTransform: unknown) {
  const transform = parseTokenTransform(rawTransform);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(sceneId) || !isId(heroId) || !transform) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return tooFast;
    return transformHeroToken(sessionId, userId, sceneId, heroId, transform);
  });
}

export async function transformMapCreatureAction(sessionId: number, creatureId: number, rawTransform: unknown) {
  const transform = parseTokenTransform(rawTransform);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || !transform) return rejectBadInput;
    return transformMapCreature(sessionId, userId, creatureId, transform);
  });
}

export async function addMapCreaturesAction(sessionId: number, rawInput: unknown) {
  const input = parseNewMapCreatures(rawInput);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !input) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return tooFast;
    return addMapCreatures(sessionId, userId, input);
  });
}

/// Персонажі, з яких майстер може зробити НІПа: власні й ті, до яких йому дали доступ.
export async function listOwnPersAction() {
  return runAsUser(async (userId) => ({ ok: true as const, value: await listBindablePers(userId) }));
}

export async function editCreatureStatblockAction(sessionId: number, creatureId: number, rawEdit: unknown) {
  const edit = parseCreatureEdit(rawEdit);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || !edit) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return tooFast;
    return editCreatureStatblock(sessionId, userId, creatureId, edit);
  });
}

export async function summonMapCreatureAction(sessionId: number, rawSummon: unknown, persId?: number) {
  const summon = parseSummonRequest(rawSummon);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !summon || (persId !== undefined && !isId(persId))) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return tooFast;
    return summonMapCreature(sessionId, userId, summon, persId);
  });
}

export async function duplicateMapCreatureAction(sessionId: number, creatureId: number, step: number, sceneId: number, rawAt: unknown = null) {
  const at = rawAt === null ? null : parseTokenPosition(rawAt, OFF_MAP_REACH);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || !isId(sceneId) || !Number.isInteger(step) || step < 1 || step > 100 || (rawAt !== null && !at)) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return tooFast;
    return duplicateMapCreature(sessionId, userId, creatureId, step, sceneId, at);
  });
}

export async function moveMapCreatureAction(sessionId: number, creatureId: number, rawPosition: unknown, rawFloor?: unknown) {
  const position = parseTokenPosition(rawPosition, OFF_MAP_REACH);
  const floor = rawFloor === undefined ? undefined : parseFloorId(rawFloor);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || !position || (rawFloor !== undefined && floor === undefined)) return rejectBadInput;
    if (!tryTakeTokenMoveSlot(userId)) return tooFast;
    return moveMapCreature(sessionId, userId, creatureId, position, floor);
  });
}

export async function removeMapCreaturesAction(sessionId: number, creatureId: number | null) {
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || (creatureId !== null && !isId(creatureId))) return rejectBadInput;
    return removeMapCreatures(sessionId, userId, creatureId);
  });
}

export async function setMapCreatureSizeAction(sessionId: number, creatureId: number, rawSize: unknown) {
  const size = parseCreatureTokenSize(rawSize);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || !size) return rejectBadInput;
    return setMapCreatureSize(sessionId, userId, creatureId, size);
  });
}

export async function setMapCreatureCutoutAction(sessionId: number, creatureId: number, isCutout: unknown) {
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || typeof isCutout !== "boolean") return rejectBadInput;
    return setMapCreatureCutout(sessionId, userId, creatureId, isCutout);
  });
}

export async function renameMapCreatureAction(sessionId: number, creatureId: number, rawName: unknown) {
  const customName = parseCustomName(rawName);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || customName === undefined) return rejectBadInput;
    return renameMapCreature(sessionId, userId, creatureId, customName);
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function postJournalMessageAction(sessionId: number, rawText: unknown, isForGm: unknown, idempotencyKey: unknown) {
  const text = parseJournalMessage(rawText);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || text === null || typeof isForGm !== "boolean" || typeof idempotencyKey !== "string" || !UUID.test(idempotencyKey)) return rejectBadInput;
    if (!tryTakeRollSlot(userId)) return tooFast;
    const posted = await insertJournalMessage(sessionId, userId, { idempotencyKey, text, isForGm });
    return posted.ok ? { ok: true as const, value: null } : posted;
  });
}

export async function setMapCreatureControllerAction(sessionId: number, creatureId: number, heroId: unknown) {
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || (heroId !== null && !isId(heroId))) return rejectBadInput;
    return setMapCreatureController(sessionId, userId, creatureId, heroId);
  });
}

export async function setMapCreatureNameHiddenAction(sessionId: number, creatureId: number, isNameHidden: unknown) {
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || typeof isNameHidden !== "boolean") return rejectBadInput;
    return setMapCreatureNameHidden(sessionId, userId, creatureId, isNameHidden);
  });
}

export async function changeMapCreatureHitPointsAction(sessionId: number, creatureId: number, rawChange: unknown) {
  const change = parseHitPointChange(rawChange);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !isId(creatureId) || !change) return rejectBadInput;
    return changeMapCreatureHitPoints(sessionId, userId, creatureId, change);
  });
}

export async function setCreatureNameModeAction(sessionId: number, rawMode: unknown) {
  const mode = parseTokenNameMode(rawMode);
  return runAsUser(async (userId) => {
    if (!isId(sessionId) || !mode) return rejectBadInput;
    return setCreatureNameMode(sessionId, userId, mode);
  });
}

export async function startCombatAction(sessionId: number, rawPick?: unknown) {
  const pick = parseCombatPick(rawPick);
  return runAsUser(async (userId) => (isId(sessionId) && pick !== undefined ? startCombat(sessionId, userId, pick) : rejectBadInput));
}

export async function endCombatAction(sessionId: number) {
  return runAsUser(async (userId) => (isId(sessionId) ? endCombat(sessionId, userId) : rejectBadInput));
}

export async function advanceCombatTurnAction(sessionId: number, rawStep: unknown) {
  const step = parseTurnStep(rawStep);
  return runAsUser(async (userId) => (isId(sessionId) && step ? advanceCombatTurn(sessionId, userId, step) : rejectBadInput));
}

export async function endOwnCombatTurnAction(sessionId: number, combatantId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(combatantId) ? endOwnCombatTurn(sessionId, userId, combatantId) : rejectBadInput));
}

export async function removeCombatantAction(sessionId: number, combatantId: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(combatantId) ? removeCombatant(sessionId, userId, combatantId) : rejectBadInput));
}

export async function setCombatantInitiativeAction(sessionId: number, combatantId: number, rawInitiative: unknown) {
  const initiative = parseInitiative(rawInitiative);
  return runAsUser(async (userId) => (isId(sessionId) && isId(combatantId) && initiative !== null ? setCombatantInitiative(sessionId, userId, combatantId, initiative) : rejectBadInput));
}

export async function addCombatantsAction(sessionId: number, rawPick?: unknown) {
  const pick = parseCombatPick(rawPick);
  return runAsUser(async (userId) => (isId(sessionId) && pick !== undefined ? addMissingCombatants(sessionId, userId, pick) : rejectBadInput));
}

export async function changeCreatureResourceAction(sessionId: number, creatureId: number, raw: unknown) {
  const change = parseCreatureResourceChange(raw);
  return runAsUser(async (userId) => isId(sessionId) && isId(creatureId) && change ? saveCreatureResourceChange(sessionId, userId, creatureId, change) : rejectBadInput);
}

export async function changeMapCreatureConditionsAction(sessionId: number, creatureId: number, rawChange: unknown) {
  const change = parseTokenConditionChange(rawChange);
  return runAsUser(async (userId) => (isId(sessionId) && isId(creatureId) && change ? changeCreatureConditions(sessionId, userId, creatureId, change) : rejectBadInput));
}

export async function changeHeroConditionsAction(sessionId: number, heroId: number, rawChange: unknown) {
  const change = parseTokenConditionChange(rawChange);
  return runAsUser(async (userId) => (isId(sessionId) && isId(heroId) && change ? changeHeroConditions(sessionId, userId, heroId, change) : rejectBadInput));
}

export async function blessRoomTargetsAction(sessionId: number, rawTargets: unknown) {
  const targets = parseRollTargets(rawTargets, GAME_SESSION_LIMITS.members * GAME_SESSION_LIMITS.heroesPerMember + MAX_SAVE_TARGETS);
  return runAsUser(async (userId) => (isId(sessionId) && targets ? markBlessedTargets(sessionId, userId, targets) : rejectBadInput));
}

export async function endRoomBlessingAction(sessionId: number) {
  return runAsUser(async (userId) => (isId(sessionId) ? clearBlessedMarks(sessionId, userId) : rejectBadInput));
}

export async function undoRollDamageAction(sessionId: number, eventSeq: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(eventSeq) ? undoRollDamage(sessionId, userId, eventSeq) : rejectBadInput));
}

export async function cancelGameRollAction(sessionId: number, eventSeq: number) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(eventSeq) ? cancelGameRoll(sessionId, userId, eventSeq) : rejectBadInput));
}

export async function confirmRollDamageAction(sessionId: number, eventSeq: number, choices: unknown) {
  return runAsUser(async (userId) => (isId(sessionId) && isId(eventSeq) ? confirmRollDamage(sessionId, userId, eventSeq, choices) : rejectBadInput));
}

export async function undoSaveDamageAction(sessionId: number, eventSeq: number, rowIndex: number) {
  const isRowIndex = Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < MAX_SAVE_TARGETS;
  return runAsUser(async (userId) => (isId(sessionId) && isId(eventSeq) && isRowIndex ? undoRollDamage(sessionId, userId, eventSeq, rowIndex) : rejectBadInput));
}
