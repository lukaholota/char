import { listClosedDoors, openDoors } from "@/rules/world3d/movement/doors";
import { buildMediaImageUrl } from "@/lib/media-url";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { listHiddenGroups } from "@/rules/world3d/combat/hidden-groups";
import { findCreatureFolk } from "@/rules/world3d/creatures/creature-folk";
import { findCreatureAura } from "@/rules/world3d/creatures/creature-aura";
import { findHoverMm } from "@/rules/world3d/creatures/creature-hover";
import { checkRecipe, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { findCreatureModel } from "@/rules/world3d/creatures/creature-registry";
import type { WorldNode, WorldUnderlay } from "@/rules/world3d/nodes";
import { buildActorKey, type WorldActorMove, type WorldActorView, type WorldNewcomer, type WorldSnapshot, type WorldTurnView } from "@/rules/world3d/protocol";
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

export async function buildSnapshot({ world, whole, everyone, combat, loot, everyZone, models, suggestedLooks, stamps }: SceneFacts, viewer: WorldViewer, knownGeometryKey: string | null): Promise<WorldSnapshot> {
  const { actors: visible, seesAt, zones, ...shown } = await showScene(viewer, world, whole, everyone, everyZone, stamps);
  const commanded = visible.filter((actor) => canCommandActor(actor, viewer));
  const stats = await findKnownMoveStats(commanded, stamps);
  warmRoutes(loadShownSpace({ ...shown, runtime: openDoors(shown.runtime, listClosedDoors(shown.document.nodes, shown.runtime)) }), commanded);
  const shownIds = new Set(shown.document.nodes.map((node) => node.id));
  const fullRuntime = readWorldRuntime(world.runtime);
  const visibleKeys = new Set(visible.map((actor) => buildActorKey(actor.ref)));
  return {
    geometryKey: shown.geometryKey,
    document: shown.geometryKey === knownGeometryKey ? null : shown.document,
    runtime: shown.runtime,
    /// Поле лишається в документі глядача, лише коли картинка призначена і йому.
    underlayUrl: world.scene.mapImageKey && canHaveWholePicture(shown.document.settings.underlay, viewer) ? buildMediaImageUrl(world.scene.mapImageKey, "full") : null,
    actors: visible.map((actor) => ({
      ...buildActorView(actor, viewer, shownIds, suggestedLooks, models.get(actor.id), stats.get(actor.id), readTurnSpend(actor, combat).dashes, seesAt, shown.document.nodes),
      ...(canCommandActor(actor, viewer) && isAwaitingGm(whole.nodes, fullRuntime, actor) ? { isHeld: true as const } : {}),
    })),
    turn: combat && buildTurnView(visible, combat, viewer),
    zones: zones.map((zone) => buildZoneView(zone, viewer, visibleKeys)),
    loot: buildWorldLootView({ whole, document: shown.document, space: loadShownSpace(shown), viewer, actors: visible, seesAt }, loot),
    ...(viewer.isGm && whole.hidden.length ? { hiddenGroups: listHiddenGroups(whole.hidden) } : {}),
  };
}

const canHaveWholePicture = (underlay: WorldUnderlay | null | undefined, { isGm }: WorldViewer) => Boolean(underlay) && (isGm || underlay?.shownTo === "all");

function buildActorView(actor: WorldActor, viewer: WorldViewer, shownIds: ReadonlySet<string>, suggestedLooks: SceneFacts["suggestedLooks"], model: ActorModel | undefined, stats: MoveStats | undefined, dashes: number, seesAt: SeesActorAt, nodes: readonly WorldNode[]): WorldActorView {
  const canMove = canCommandActor(actor, viewer);
  const move = readLiveMove(actor.row.lastMove as StoredMove | null, canMove);
  return {
    key: buildActorKey(actor.ref),
    at: actor.at,
    /// Під ногами може бути таємний вузол: його id гравцеві не кажемо.
    supportId: shownIds.has(actor.row.supportId ?? "") ? actor.row.supportId : null,
    facing: actor.row.facing,
    mode: actor.row.moveMode as WorldActorView["mode"],
    revision: actor.row.revision,
    canMove,
    isFoe: !actor.isAlly,
    ...describeBody(actor, suggestedLooks, model),
    ...(stats ? { ability: toAbilityView(stats, actor, dashes) } : {}),
    move: move && cutUnseenStart(move, (at) => seesAt(actor, at), nodes),
  };
}

export function describeBody(actor: WorldActor, suggestedLooks: SceneFacts["suggestedLooks"], model: ActorModel | undefined): WorldNewcomer {
  const creature = findShownCreature(actor);
  const look = findShownLook(actor, suggestedLooks) ?? (model || creature ? null : findFolkLook(actor));
  const hoverMm = creature || look ? findHoverMm(findStatblockRef(actor)?.creatureKey) : undefined;
  /// Аура так само видає вид істоти, тож власна картинка майстра ховає й її.
  const aura = actor.row.creature?.customImageKey ? undefined : findCreatureAura(findStatblockRef(actor)?.creatureKey);
  return { size: actor.size, look, ...(model ? { model } : {}), ...(creature ? { creature } : {}), ...(hoverMm ? { hoverMm } : {}), ...(aura ? { aura } : {}) };
}

/// Герой без збереженого вигляду постає за расою, класом і вдягненим; збереженого типовий не перебиває.
function findShownLook({ row: { member } }: WorldActor, suggestedLooks: SceneFacts["suggestedLooks"]): WorldActorView["look"] {
  if (!member?.pers || member.pers.wildshapes.length) return null;
  return parseHeroAppearance(member.pers.appearance?.recipe) ?? suggestedLooks.get(member.persId!) ?? null;
}

/// Рецепт видає вид істоти, тож діє те саме правило, що й для портрета на пласкій мапі: власна картинка майстра приховує стандартну від усіх.
function findShownCreature(actor: WorldActor): CreatureRecipe | null {
  if (actor.row.creature?.customImageKey || parseHeroAppearance(actor.row.creatureLook)) return null;
  const own = checkRecipe(actor.row.creatureLook);
  return own.isReady ? own.recipe : findCreatureModel(findStatblockRef(actor)?.creatureKey, actor.size);
}

/// Людиноподібна істота без власної моделі стоїть на полі тілом героя. Картинка й вирізана фігурка майстра лишаються його вибором.
function findFolkLook({ row, size }: WorldActor): WorldActorView["look"] {
  if (!row.creature || row.creatureId === null || row.creature.customImageKey || row.creature.isCutout) return null;
  return parseHeroAppearance(row.creatureLook) ?? findCreatureFolk(row.creature.creatureKey, row.creatureId, size);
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
