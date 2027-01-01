import { prisma } from "@/lib/prisma";
import type { WorldActorRef, WorldNewcomer } from "@/rules/world3d/protocol";
import { findSuggestedLooks } from "@/server/db/character-sheet-look";
import { findActorModels } from "@/server/db/game-world-actor-models";
import { ACTOR_SELECT, describeActors, type WorldActorRow } from "@/server/db/game-world-actors";
import { findSheetStamps } from "@/server/db/game-world-hero-sheets";
import { listLooklessHero } from "@/server/db/game-world-shared-read";
import { describeBody } from "@/server/db/game-world-snapshot";

/// Рядка на сцені ще немає: лише те, від чого залежить вигляд.
const UNPLACED = {
  id: 0, memberId: null, creatureId: null, xMm: 0, yMm: 0, zMm: 0, supportId: null, facing: 0, moveMode: "walk", revision: 0, lastMove: null, turnKey: null, turnSpentMm: 0, turnDashes: 0,
  creatureLook: null, assetId: null, assetVersion: null, member: null, creature: null, token: { lightBrightFeet: 0, lightDimFeet: 0, darkvisionFeet: null },
} satisfies WorldActorRow;

/// Тіло того, кого майстер несе на сцену, — таке саме, яким воно там постане.
export async function findNewcomerBody(sessionId: number, sceneId: number, ref: WorldActorRef): Promise<WorldNewcomer | null> {
  const row = await findNewcomerRow(sessionId, sceneId, ref);
  if (!row) return null;
  const [actor] = await describeActors([row]);
  const heroes = listLooklessHero(actor);
  const [models, suggestedLooks] = await Promise.all([findActorModels([actor]), findSuggestedLooks(heroes, findSheetStamps(heroes))]);
  return describeBody(actor, suggestedLooks, models.get(actor.id));
}

async function findNewcomerRow(sessionId: number, sceneId: number, ref: WorldActorRef): Promise<WorldActorRow | null> {
  if (ref.kind === "hero") {
    const member = await prisma.gameSessionMember.findFirst({ where: { id: ref.memberId, gameSessionId: sessionId, persId: { not: null } }, select: ACTOR_SELECT.member.select });
    return member && { ...UNPLACED, memberId: ref.memberId, member };
  }
  const creature = await prisma.gameMapCreature.findFirst({ where: { id: ref.creatureId, gameSceneId: sceneId, gameSessionId: sessionId }, select: ACTOR_SELECT.creature.select });
  return creature && { ...UNPLACED, creatureId: ref.creatureId, creature };
}
