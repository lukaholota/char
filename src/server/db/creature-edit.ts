import { prisma } from "@/lib/prisma";
import { applyCreatureEdit, type CreatureEdit } from "@/lib/logic/creature-edit";
import { parseCreatureHitPoints } from "@/rules/wildshape";
import { storeCreature } from "@/server/db/custom-creatures";
import { findActiveGmSession, signalGameSession, type GameSessionResult } from "@/server/db/game-sessions";
import { changeCreatureHitPoints } from "@/server/db/linked-creatures";
import { findRoomCreature } from "@/server/db/room-creatures";

/// Правка стосується цієї істоти та її однойменних копій на сцені; бестіарій і решта сцен не змінюються.
/// shortcut: кожна правка — новий рядок, старі не прибираються; чистити, коли таблиця стане помітною.
export async function editCreatureStatblock(sessionId: number, userId: number, creatureId: number, edit: CreatureEdit): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const token = await prisma.gameMapCreature.findFirst({ where: { id: creatureId, gameSessionId: sessionId }, select: { creatureKey: true, ruleset: true, customName: true, gameSceneId: true } });
  if (!token) return { ok: false, error: "creature_gone" };
  const original = await findRoomCreature(token.creatureKey, token.ruleset);
  if (!original || original.persId) return { ok: false, error: "bad_creature" };
  const edited = { ...applyCreatureEdit(original, edit), ruleset: token.ruleset };
  const creatureKey = await storeCreature(edited);
  await prisma.gameMapCreature.updateMany({ where: { ...token, gameSessionId: sessionId }, data: { creatureKey } });
  const hitPoints = edit.hp === undefined ? null : parseCreatureHitPoints(edit.hp);
  if (hitPoints !== null) await changeCreatureHitPoints([creatureKey], null, hitPoints);
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}
