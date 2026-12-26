import { buildMediaImageUrl } from "@/lib/media-url";
import { parseHeroAppearance } from "@/rules/world3d/appearance";
import { checkRecipe, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { findCreatureModel } from "@/rules/world3d/creatures/creature-registry";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildActorKey, type WorldActorMove, type WorldActorView, type WorldSnapshot, type WorldTurnView } from "@/rules/world3d/protocol";
import { FRESH_TURN } from "@/rules/world3d/turn";
import type { ActorModel } from "@/server/db/game-world-actor-models";
import { findStatblockRef, toAbilityView, type MoveStats, type WorldActor } from "@/server/db/game-world-actors";
import { loadShownSpace, readWorldRuntime } from "@/server/db/game-world-documents";
import { findKnownMoveStats } from "@/server/db/game-world-hero-sheets";
import { buildWorldLootView } from "@/server/db/game-world-loot-view";
import { isAwaitingGm } from "@/server/db/game-world-passages";
import { warmRoutes } from "@/server/db/game-world-routes";
import { readSharedScene, type SceneFacts } from "@/server/db/game-world-shared-read";
import { cutUnseenStart, type SeesActorAt } from "@/server/db/game-world-sight";
import { buildZoneView } from "@/server/db/game-world-zones";
import { canCommandActor, isActorTurn, readTurnSpend, showScene, toViewer, type StoredMove, type WorldCombat, type WorldViewer } from "@/server/db/game-worlds";

const LIVE_MOVE_MS = 12_000;

/// Право дивитися звіряємо ще раз, уже за місцями зі спільного читання: поки глядач чекав, його могли вилучити чи перевести.
export async function findWorldSnapshot(sessionId: number, sceneId: number, { userId }: Pick<WorldViewer, "userId">, knownGeometryKey: string | null): Promise<WorldSnapshot | null> {
  const facts = await readSharedScene(sessionId, sceneId);
  const seat = facts?.seats.find((candidate) => candidate.userId === userId);
  const viewer = seat && toViewer(seat, sceneId);
  return facts && viewer ? buildSnapshot(facts, viewer, knownGeometryKey) : null;
}

export async function buildSnapshot({ world, whole, everyone, combat, loot, everyZone, models, stamps }: SceneFacts, viewer: WorldViewer, knownGeometryKey: string | null): Promise<WorldSnapshot> {
  const { actors: visible, seesAt, zones, ...shown } = await showScene(viewer, world, whole, everyone, everyZone, stamps);
  const commanded = visible.filter((actor) => canCommandActor(actor, viewer));
  const stats = await findKnownMoveStats(commanded, stamps);
  warmRoutes(loadShownSpace(shown), commanded);
  const shownIds = new Set(shown.document.nodes.map((node) => node.id));
  const fullRuntime = readWorldRuntime(world.runtime);
  const visibleKeys = new Set(visible.map((actor) => buildActorKey(actor.ref)));
  return {
    geometryKey: shown.geometryKey,
    document: shown.geometryKey === knownGeometryKey ? null : shown.document,
    runtime: shown.runtime,
    /// Поле лишається в документі глядача, лише коли картинка призначена і йому.
    underlayUrl: world.scene.mapImageKey && shown.document.settings.underlay ? buildMediaImageUrl(world.scene.mapImageKey, "full") : null,
    actors: visible.map((actor) => ({
      ...buildActorView(actor, viewer, shownIds, models.get(actor.id), stats.get(actor.id), readTurnSpend(actor, combat).dashes, seesAt, shown.document.nodes),
      ...(canCommandActor(actor, viewer) && isAwaitingGm(whole.nodes, fullRuntime, actor) ? { isHeld: true as const } : {}),
    })),
    turn: combat && buildTurnView(visible, combat, viewer),
    zones: zones.map((zone) => buildZoneView(zone, viewer, visibleKeys)),
    loot: buildWorldLootView({ whole, document: shown.document, space: loadShownSpace(shown), viewer, actors: visible, seesAt }, loot),
  };
}

function buildActorView(actor: WorldActor, viewer: WorldViewer, shownIds: ReadonlySet<string>, model: ActorModel | undefined, stats: MoveStats | undefined, dashes: number, seesAt: SeesActorAt, nodes: readonly WorldNode[]): WorldActorView {
  const canMove = canCommandActor(actor, viewer);
  const move = readLiveMove(actor.row.lastMove as StoredMove | null, canMove);
  const creature = findShownCreature(actor);
  return {
    key: buildActorKey(actor.ref),
    at: actor.at,
    /// Під ногами може бути таємний вузол: його id гравцеві не кажемо.
    supportId: shownIds.has(actor.row.supportId ?? "") ? actor.row.supportId : null,
    facing: actor.row.facing,
    mode: actor.row.moveMode as WorldActorView["mode"],
    revision: actor.row.revision,
    size: actor.size,
    canMove,
    isFoe: !actor.isAlly,
    look: actor.row.member?.pers?.wildshapes.length ? null : parseHeroAppearance(actor.row.member?.pers?.appearance?.recipe),
    ...(model ? { model } : {}),
    ...(creature ? { creature } : {}),
    ...(stats ? { ability: toAbilityView(stats, actor, dashes) } : {}),
    move: move && cutUnseenStart(move, (at) => seesAt(actor, at), nodes),
  };
}

/// Рецепт видає вид істоти, тож діє те саме правило, що й для портрета на пласкій мапі: власна картинка майстра приховує стандартну від усіх.
function findShownCreature(actor: WorldActor): CreatureRecipe | null {
  if (actor.row.creature?.customImageKey) return null;
  const own = checkRecipe(actor.row.creatureLook);
  return own.isReady ? own.recipe : findCreatureModel(findStatblockRef(actor)?.creatureKey, actor.size);
}

/// Шлях, пройдений невидимим, глядачам не дістається навіть після розкриття.
function readLiveMove(move: StoredMove | null, canMove: boolean): WorldActorMove | null {
  const ageMs = move ? Date.now() - move.at : 0;
  if (!move || ageMs > LIVE_MOVE_MS || (move.isHidden && !canMove)) return null;
  return { points: move.points, durationMs: move.durationMs, mode: move.mode, ageMs };
}

function buildTurnView(actors: WorldActor[], combat: WorldCombat, viewer: WorldViewer): WorldTurnView | null {
  const actor = actors.find((candidate) => isActorTurn(candidate, combat));
  return actor ? { key: buildActorKey(actor.ref), ...(canCommandActor(actor, viewer) ? readTurnSpend(actor, combat) : FRESH_TURN) } : null;
}
