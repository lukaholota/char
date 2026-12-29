import type { GameRoll, HiddenCreature } from "@/rules/game-roll";
import type { GameRollSavesDraft } from "@/rules/game-roll-saves";
import { toEntitySlug } from "@/lib/slug-utils";
import { findActorBody } from "@/rules/world3d/actor-body";
import { isSpreading } from "@/rules/world3d/spread";
import { isBodyInVolume } from "@/rules/world3d/volumes";
import { blockRays } from "@/rules/world3d/zone-space";
import { listWorldActors, type WorldActor } from "@/server/db/game-world-actors";
import { loadPlayedWorld, loadShownSpace, showWorld } from "@/server/db/game-world-documents";
import { judgeZones, readZones } from "@/server/db/game-world-zones";
import { findSceneWorld, findWorldCombat, findWorldViewer, showScene } from "@/server/db/game-worlds";

/// Цілі площі, про які кидок не каже своєму авторові.
export type UnseenTargets = { creatures: ReadonlyMap<number, HiddenCreature>; heroes: ReadonlyMap<number, HiddenCreature> };
type AreaTargets = { saves: GameRollSavesDraft | null; unseen?: UnseenTargets };
type AreaRoll = { roll: GameRoll; saves?: GameRollSavesDraft | null };
type RollScene = { sessionId: number; sceneId: number | null; author: { userId: number; isGm: boolean } };

/// Гравець вибирає лише серед тих, кого бачить; решту, хто стоїть у площі, додає сервер.
/// shortcut: прихованість рахується від автора кидка: інший гравець, який ціль бачить, рядка не дістане; міняти, коли стіл цього забракне.
export async function addUnseenTargets({ sessionId, sceneId, author }: RollScene, { roll, saves = null }: AreaRoll): Promise<AreaTargets> {
  const cue = roll.worldCue;
  if (!saves || author.isGm || !cue?.volume || sceneId === null || cue.sceneId !== sceneId) return { saves };
  const [viewer, world] = await Promise.all([findWorldViewer(sessionId, author.userId, sceneId), findSceneWorld(sessionId, sceneId)]);
  if (!viewer || !world) return { saves };
  const [document, everyone, zoneReading] = await Promise.all([loadPlayedWorld(world), listWorldActors(world.id), readZones(world.id, () => findWorldCombat(sessionId, sceneId))]);
  const zones = await judgeZones(zoneReading, everyone);
  const { actors: seen } = await showScene(viewer, world, document, everyone, zones);
  const seenIds = new Set(seen.map(({ id }) => id));
  const unseen = everyone.filter(({ id }) => !seenIds.has(id));
  const space = blockRays(loadShownSpace(showWorld(world, document, true)), zones);
  const isAround = cue.spell !== null && isSpreading(cue.ruleset ?? saves.spell?.ruleset ?? "RULES_2014", toEntitySlug(cue.spell));
  const { volume } = cue;
  const hit = unseen.filter((actor) => isBodyInVolume(volume, { at: actor.at, body: findActorBody(actor.size) }, space, isAround));
  const [unseenCreatures, unseenHeroes] = [collectTargets(unseen, findCreatureId), collectTargets(unseen, findPersId)];
  const [creatures, heroes] = [collectTargets(hit, findCreatureId), collectTargets(hit, findPersId)];
  /// Вгаданий номер прихованої цілі не має ні шкодити їй здалеку, ні назвати її.
  const creatureIds = [...saves.creatureIds.filter((id) => !unseenCreatures.has(id)), ...creatures.keys()];
  const persIds = [...saves.persIds.filter((id) => !unseenHeroes.has(id)), ...heroes.keys()];
  return { saves: { ...saves, creatureIds, persIds }, unseen: { creatures, heroes } };
}

const findCreatureId = ({ ref }: WorldActor) => (ref.kind === "creature" ? ref.creatureId : null);
const findPersId = ({ row }: WorldActor) => row.member?.persId ?? null;

function collectTargets(actors: readonly WorldActor[], findId: (actor: WorldActor) => number | null): ReadonlyMap<number, HiddenCreature> {
  return new Map(actors.flatMap((actor) => {
    const id = findId(actor);
    return id === null ? [] : [[id, actor.ownerUserId === null ? {} : { ownerUserId: actor.ownerUserId }] as const];
  }));
}
