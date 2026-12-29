import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findViewedSceneId } from "@/rules/game-scenes";
import type { PlayedWorld } from "@/rules/world3d/combat/hidden-groups";
import type { WorldDocument } from "@/rules/world3d/nodes";
import { buildActorKey, type WorldActorMove } from "@/rules/world3d/protocol";
import { buildTurnKey, FRESH_TURN, type TurnSpend } from "@/rules/world3d/turn";
import { findMembership, GAME_SESSION_SIGNAL_CHANNEL } from "@/server/db/game-sessions";
import type { WorldActor } from "@/server/db/game-world-actors";
import { showWorld, toJson, type ShownWorld, type WorldRow } from "@/server/db/game-world-documents";
import type { SheetStamps } from "@/server/db/game-world-hero-sheets";
import { findPlayerSight, OPEN_SIGHT, type PlayerSight, type SeesActorAt } from "@/server/db/game-world-sight";
import { canControlZone, type WorldZone } from "@/server/db/game-world-zones";

type Transaction = Prisma.TransactionClient;
export type WorldViewer = { userId: number; isGm: boolean; isArchived: boolean };
export type SceneSeat = { userId: number; role: string; openSceneId: number | null; activeSceneId: number | null; isArchived: boolean };
export type WorldCombat = { turnKey: string; round: number; persId: number | null; creatureId: number | null };
export type StoredMove = Omit<WorldActorMove, "ageMs"> & { at: number; isHidden: boolean };

export const WORLD_ROW_SELECT = { id: true, publishedRevision: true, runtimeRevision: true, runtime: true, scene: { select: { mapImageKey: true } } } as const;

export async function createSceneWorld(tx: Transaction, sceneId: number, { settings, nodes }: WorldDocument): Promise<number> {
  const world = await tx.gameWorld.create({ data: { sceneId, settings: toJson(settings), publishedRevision: 1, publishedAt: new Date() }, select: { id: true } });
  await tx.gameWorldNode.createMany({ data: nodes.map((node) => ({ worldId: world.id, nodeId: node.id, doc: toJson(node) })) });
  await tx.gameWorldVersion.create({ data: { worldId: world.id, publishedRevision: 1, settings: toJson(settings), nodes: toJson(nodes) } });
  return world.id;
}

/// Гравець дістає лише ту сцену, яку йому показано; майстер — будь-яку сцену своєї кампанії.
export async function findWorldViewer(sessionId: number, userId: number, sceneId: number): Promise<WorldViewer | null> {
  const membership = await findMembership(sessionId, userId);
  if (!membership) return null;
  const { role, openSceneId, gameSession: { activeSceneId, archivedAt } } = membership;
  return toViewer({ userId, role, openSceneId, activeSceneId, isArchived: archivedAt !== null }, sceneId);
}

export function toViewer({ userId, role, isArchived, ...scenes }: SceneSeat, sceneId: number): WorldViewer | null {
  const isGm = role === "GM";
  return isGm || findViewedSceneId(scenes) === sceneId ? { userId, isGm, isArchived } : null;
}

export const findSceneWorld = (sessionId: number, sceneId: number): Promise<WorldRow | null> =>
  prisma.gameWorld.findFirst({ where: { sceneId, scene: { sessionId }, publishedRevision: { gt: 0 } }, select: WORLD_ROW_SELECT });

type CombatRow = { round: number; combatantId: number | null; persId: number | null; creatureId: number | null };

export async function findWorldCombat(sessionId: number, sceneId: number, client: Transaction | typeof prisma = prisma): Promise<WorldCombat | null> {
  const [combat] = await client.$queryRaw<CombatRow[]>`
    SELECT s.combat_round AS round, c.game_combatant_id AS "combatantId", c.pers_id AS "persId", c.game_map_creature_id AS "creatureId"
    FROM game_session s LEFT JOIN game_combatant c ON c.game_combatant_id = s.combat_current_combatant_id
    WHERE s.game_session_id = ${sessionId} AND s.combat_round IS NOT NULL AND COALESCE(s.combat_scene_id, s.active_scene_id) = ${sceneId}`;
  return combat ? { turnKey: buildTurnKey(combat.round, combat.combatantId ?? 0), round: combat.round, persId: combat.persId, creatureId: combat.creatureId } : null;
}

export const isActorTurn = (actor: WorldActor, combat: WorldCombat) =>
  actor.ref.kind === "hero" ? combat.persId !== null && actor.row.member?.persId === combat.persId : actor.ref.creatureId === combat.creatureId;
export const canCommandActor = (actor: WorldActor, viewer: WorldViewer) => viewer.isGm || actor.ownerUserId === viewer.userId;
/// Витрата живе разом із ключем ходу: новий хід — знову нуль.
export const readTurnSpend = (actor: WorldActor, combat: WorldCombat | null): TurnSpend =>
  combat && isActorTurn(actor, combat) && actor.row.turnKey === combat.turnKey ? { spentMm: actor.row.turnSpentMm, dashes: actor.row.turnDashes } : FRESH_TURN;

export type SceneView = ShownWorld & { actors: WorldActor[]; zones: WorldZone[]; seesAt: SeesActorAt };

/// Одне джерело того, що глядач бачить: і знімок, і сцена його команди (Р100).
export async function showScene(viewer: WorldViewer, world: WorldRow, document: PlayedWorld, actors: readonly WorldActor[], zones: readonly WorldZone[] = [], stamps?: SheetStamps): Promise<SceneView> {
  const shownActors = actors.filter((actor) => isActorShown(actor, viewer));
  /// Таємна стіна закриває огляд лише тим, хто про неї знає: інакше її видала б порожнеча за нею.
  const known = zones.filter((zone) => !zone.isHidden || canControlZone(zone, viewer));
  const { seesAt, seesZone }: PlayerSight = viewer.isGm || document.settings.sight !== "heroes" ? OPEN_SIGHT : await findPlayerSight(viewer.userId, world, document, shownActors, known, stamps);
  // shortcut: хто зайшов за ріг, зникає одразу, а не дійшовши до рогу; плавний вихід потребує кінця шляху, що сам видає місце.
  const visible = shownActors.filter((actor) => seesAt(actor, actor.at));
  const isAnchorShown = ({ anchorKey }: WorldZone) => anchorKey === null || visible.some((actor) => buildActorKey(actor.ref) === anchorKey);
  return { ...showWorld(world, document, viewer.isGm), actors: visible, zones: known.filter((zone) => isAnchorShown(zone) && (zone.ownerUserId === viewer.userId || seesZone(zone))), seesAt };
}

export const isActorShown = (actor: WorldActor, viewer: WorldViewer) => !actor.isHidden || canCommandActor(actor, viewer);

/// Сигнал не несе нічого, крім «перечитай»: приховане чують лише майстер і власники прихованого. З транзакцією в db стіл дізнається про запис напевно: подія йде разом із ним або не йде зовсім.
export async function signalGameWorld(sessionId: number, sceneId: number, isGmOnly = false, ownerUserIds: readonly number[] = [], db: Pick<Prisma.TransactionClient, "$executeRaw"> = prisma): Promise<void> {
  /// Через jsonb текст однаковий із сигналом зон, а однакові сигнали однієї транзакції база зливає в один.
  await db.$executeRaw`SELECT pg_notify(${GAME_SESSION_SIGNAL_CHANNEL}, (${JSON.stringify({ s: sessionId, k: "world", c: sceneId, ...(isGmOnly ? { g: 1, o: ownerUserIds } : {}) })}::jsonb)::text)`;
}
