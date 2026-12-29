import { prisma } from "@/lib/prisma";
import type { EmoteId } from "@/rules/world3d/emotes";
import { buildActorKey } from "@/rules/world3d/protocol";
import { canAct } from "@/rules/world3d/turn";
import { GAME_SESSION_SIGNAL_CHANNEL } from "@/server/db/game-sessions";
import type { WorldActor } from "@/server/db/game-world-actors";
import { readSharedScene } from "@/server/db/game-world-shared-read";
import { canCommandActor, showScene, toViewer, type WorldViewer } from "@/server/db/game-worlds";

export type EmoteRefusal = "gone" | "forbidden" | "helpless";

/// Емоція живе лише в сигналі: ні журналу, ні запису в базі.
export async function signalActorEmote(sessionId: number, userId: number, sceneId: number, key: string, emote: EmoteId): Promise<EmoteRefusal | null> {
  const seen = await findSeenActor(sessionId, userId, sceneId, key);
  if (!seen) return "gone";
  const refusal = refuseEmote(seen);
  if (refusal) return refusal;
  await prisma.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, ${JSON.stringify({ s: sessionId, k: "emote", c: sceneId, a: key, e: emote })})`;
  return null;
}

/// Емоція істоти, якої глядач не бачить, видала б її саму, тож кожен потік питає про свого глядача.
export const canSeeActor = async (sessionId: number, userId: number, sceneId: number, key: string) => (await findSeenActor(sessionId, userId, sceneId, key)) !== null;

function refuseEmote({ viewer, actor }: { viewer: WorldViewer; actor: WorldActor }): EmoteRefusal | null {
  if (!canCommandActor(actor, viewer)) return "forbidden";
  return !viewer.isGm && (actor.isDown || !canAct(actor.conditions)) ? "helpless" : null;
}

async function findSeenActor(sessionId: number, userId: number, sceneId: number, key: string) {
  const facts = await readSharedScene(sessionId, sceneId);
  const seat = facts?.seats.find((candidate) => candidate.userId === userId);
  const viewer = seat && toViewer(seat, sceneId);
  if (!facts || !viewer) return null;
  const { actors } = await showScene(viewer, facts.world, facts.whole, facts.everyone, facts.everyZone, facts.stamps);
  const actor = actors.find(({ ref }) => buildActorKey(ref) === key);
  return actor ? { viewer, actor } : null;
}
