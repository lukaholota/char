import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isTokenInvisible } from "@/rules/token-conditions";
import { findActorBody } from "@/rules/world3d/actor-body";
import { canTouchThing } from "@/rules/world3d/combat/touch";
import { listEntranceSpots } from "@/rules/world3d/inspect";
import { buildOpeningKey, type WorldRuntime, type ZoneNode } from "@/rules/world3d/nodes";
import type { Occupant } from "@/rules/world3d/path";
import { refuseCommand, type WorldActorRef, type WorldCommand, type WorldReply } from "@/rules/world3d/protocol";
import { listWorldThings, type WorldThing } from "@/rules/world3d/things";
import { buildTurnKey } from "@/rules/world3d/turn";
import { findDistanceMm, findFlatDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import { insertJournalMessage } from "@/server/db/game-roll-events";
import { signalWithin } from "@/server/db/game-session-signals";
import { IN_ACTIVE_PARTY } from "@/server/db/game-sessions";
import { findActorSize, listWorldActors, type WorldActor } from "@/server/db/game-world-actors";
import { retryWhenBusy } from "@/server/db/game-world-busy";
import { digest, loadPublishedWorld, loadShownSpace, readWorldRuntime, toJson, type WorldRow } from "@/server/db/game-world-documents";
import { planAnswerLoot, planChangeLoot, planDropLoot, planGiveLoot, planPlaceLoot, planRemoveLoot, planTakeLoot } from "@/server/db/game-world-loot";
import { findActorMoveStats, planBudget, planGather, planMove, planPush, planTeleport } from "@/server/db/game-world-moves";
import { bringPlayerAlong, findPlayerScenes } from "@/server/db/game-world-party";
import { loadRoomCreatures } from "@/server/db/room-creatures";
import { createQueue } from "@/server/db/game-world-queue";
import { findActor, isInTurn, listOccupants, placeActor, PlanRefusal, refuse, refuseIdle, type Plan, type Planned, type Refusal, type Scene, type Transaction } from "@/server/db/game-world-scene";
import { planZoneCast, planZoneMove, planZoneRemove, planZoneShow } from "@/server/db/game-world-zone-commands";
import { buildZoneStamp, judgeZones, readZones } from "@/server/db/game-world-zones";
import { canCommandActor, findSceneWorld, findWorldCombat, findWorldViewer, showScene, signalGameWorld, type WorldViewer } from "@/server/db/game-worlds";

const ATTEMPTS = 6;
const RECEIPT_LIFETIME_MS = 24 * 3600 * 1000;
const takeTurn = createQueue();

export const runWorldCommand = (sessionId: number, userId: number, sceneId: number, command: WorldCommand): Promise<WorldReply> =>
  retryWhenBusy(() => takeTurn(sceneId, () => tryWorldCommand(sessionId, userId, sceneId, command)));

/// Шлях рахується поза блокуванням; якщо світ за цей час змінився — рахуємо наново, а не пишемо застаріле.
async function tryWorldCommand(sessionId: number, userId: number, sceneId: number, command: WorldCommand): Promise<WorldReply> {
  const viewer = await findWorldViewer(sessionId, userId, sceneId);
  if (!viewer) return refuseCommand("forbidden");
  if (viewer.isArchived) return refuseCommand("archived");
  let first: Plan | null = null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const world = await findSceneWorld(sessionId, sceneId);
    if (!world) return refuseCommand("gone");
    const repeated = await findReceipt(world.id, userId, command);
    if (repeated) return repeated;
    /// Повтор міг прийти, доки перша спроба ще писала: дію вже зроблено, тож відповідь — її квитанція, а не відмова.
    const refuse = async (refusal: WorldReply) => (await findReceipt(world.id, userId, command)) ?? refusal;
    const scene = await loadScene(sessionId, sceneId, viewer, world);
    const plan = await planCommand(scene, command);
    if ("reason" in plan) return refuse(plan);
    first ??= plan;
    if (plan.outcome !== first.outcome) return refuse(refuseCommand("stale"));
    const reply = await commitPlan(scene, command, plan);
    if (!reply) continue;
    if (!reply.ok) return refuse(reply);
    await Promise.all([removeOldReceipts(world.id), writeJournal(scene, command, plan)]);
    return reply;
  }
  return refuseCommand("stale");
}

async function loadScene(sessionId: number, sceneId: number, viewer: WorldViewer, world: WorldRow): Promise<Scene> {
  const [whole, everyone, zoneReading] = await Promise.all([loadPublishedWorld(world), listWorldActors(world.id), readZones(world.id, () => findWorldCombat(sessionId, sceneId))]);
  const everyZone = await judgeZones(zoneReading, everyone);
  const { geometryKey, document, runtime, actors, zones, seesAt } = await showScene(viewer, world, whole, everyone, everyZone);
  const space = loadShownSpace({ geometryKey, document, runtime });
  return { sessionId, sceneId, viewer, world, combat: zoneReading.combat, geometryKey, document, runtime, space, actors, zones, seesAt, whole, unseen: everyone.filter((actor) => !actors.includes(actor)), everyZone };
}

const listCommandOwners = (scene: Scene, command: WorldCommand): number[] =>
  ("actor" in command ? [command.actor] : "actors" in command ? command.actors : []).flatMap((ref) => findActor(scene, ref)?.ownerUserId ?? []);

async function findReceipt(worldId: number, userId: number, command: WorldCommand): Promise<WorldReply | null> {
  const receipt = await prisma.gameWorldReceipt.findUnique({ where: { worldId_userId_commandId: { worldId, userId, commandId: command.commandId } }, select: { payloadDigest: true, result: true } });
  if (!receipt) return null;
  return receipt.payloadDigest.trim() === digest(command) ? (receipt.result as unknown as WorldReply) : refuseCommand("invalid");
}

type LockedRow = { is_archived: boolean; published_revision: number; runtime_revision: number; runtime: Prisma.JsonValue; combat_round: number | null; combat_scene_id: number | null; combatant_id: number | null };

/// Кожен запит тут тримає весь стіл у черзі: усе, що можна, пораховано до блокування. runtime_revision збільшує кожна виконана дія.
const commitPlan = (scene: Scene, command: WorldCommand, plan: Plan): Promise<WorldReply | null> =>
  prisma.$transaction(async (tx) => {
    const { sessionId, sceneId, viewer, world, combat } = scene;
    const [locked] = await tx.$queryRaw<LockedRow[]>`
      SELECT s.archived_at IS NOT NULL AS is_archived, w.published_revision, w.runtime_revision, w.runtime, s.combat_round, COALESCE(s.combat_scene_id, s.active_scene_id) AS combat_scene_id, s.combat_current_combatant_id AS combatant_id
      FROM game_session s JOIN game_world w ON w.world_id = ${world.id} WHERE s.game_session_id = ${sessionId} FOR SHARE OF s FOR UPDATE OF w`;
    if (locked?.is_archived) return refuseCommand("archived");
    if (locked?.published_revision !== world.publishedRevision || readLockedTurn(locked, sceneId) !== (combat?.turnKey ?? null)) return null;
    const runtime = readWorldRuntime(locked.runtime);
    if (locked.runtime_revision !== world.runtimeRevision && !(await isPlanStillTrue(tx, scene, command, runtime))) return null;
    const reply: WorldReply = { ok: true, commandId: command.commandId, ...(await plan.apply?.(tx)) };
    await tx.gameWorld.update({ where: { id: world.id }, data: { runtimeRevision: { increment: 1 }, ...(plan.changeRuntime ? { runtime: toJson(plan.changeRuntime(runtime)) } : {}) }, select: { id: true } });
    await tx.gameWorldReceipt.create({ data: { worldId: world.id, userId: viewer.userId, commandId: command.commandId, payloadDigest: digest(command), result: toJson(reply) }, select: { worldId: true } });
    await signalGameWorld(sessionId, sceneId, plan.isHidden, plan.owners ?? listCommandOwners(scene, command), tx);
    if (plan.changesRoom) await signalWithin(tx, sessionId, "session");
    return reply;
  }).catch((error: unknown) => (error instanceof PlanRefusal ? error.refusal : isActorLost(error) ? null : Promise.reject(error)));

/// Учасника вилучили на мапі вже після плану: наступна спроба побачить, що його нема.
const isActorLost = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2025" || error.code === "P2003");

/// Чужа дія, що не зачепила ні проходів, ні учасників (світло, наприклад), плану не скасовує. Ту саму команду, вже виконану паралельно, видає квитанція.
async function isPlanStillTrue(tx: Transaction, { world, viewer, actors, unseen, everyZone }: Scene, { commandId }: WorldCommand, runtime: WorldRuntime): Promise<boolean> {
  const planned = readWorldRuntime(world.runtime);
  if (digest([planned.openings, planned.revealed]) !== digest([runtime.openings, runtime.revealed])) return false;
  const [rows, repeats, zones] = [
    await tx.gameWorldActor.findMany({ where: { worldId: world.id }, orderBy: { id: "asc" }, select: { id: true, revision: true, turnKey: true, turnSpentMm: true, turnDashes: true } }),
    await tx.gameWorldReceipt.count({ where: { worldId: world.id, userId: viewer.userId, commandId } }),
    await tx.gameWorldZone.findMany({ where: { worldId: world.id }, select: { id: true, isHidden: true, volume: true, anchorActorId: true } }),
  ];
  const known = [...actors, ...unseen].map(({ row }) => row).sort((one, other) => one.id - other.id);
  return repeats === 0 && digest(buildZoneStamp(zones.map((zone) => ({ ...zone, isAnchored: zone.anchorActorId !== null })))) === digest(buildZoneStamp(everyZone.map((zone) => ({ ...zone, isAnchored: zone.anchorKey !== null })))) && digest(rows) === digest(known.map(({ id, revision, turnKey, turnSpentMm, turnDashes }) => ({ id, revision, turnKey, turnSpentMm, turnDashes })));
}

const readLockedTurn = (row: LockedRow, sceneId: number) => (row.combat_round === null || row.combat_scene_id !== sceneId ? null : buildTurnKey(row.combat_round, row.combatant_id ?? 0));

/// Окремо від самої дії: журнал блокує всю кімнату, а дія вже тримає її спільно — дві сцени водночас чекали б одна одну.
const writeJournal = async ({ sessionId, viewer }: Scene, { commandId }: WorldCommand, { journal }: Plan) =>
  journal && insertJournalMessage(sessionId, viewer.userId, { idempotencyKey: commandId, ...journal }).catch((error: unknown) => console.warn("Рядок журналу не записано", sessionId, error));

/// Прибирання не має ні тримати стіл, ні псувати вже виконану дію.
const removeOldReceipts = (worldId: number) =>
  prisma.gameWorldReceipt.deleteMany({ where: { worldId, createdAt: { lt: new Date(Date.now() - RECEIPT_LIFETIME_MS) } } }).catch(() => null);

function planCommand(scene: Scene, command: WorldCommand): Promise<Planned> | Planned {
  switch (command.kind) {
    case "move": return planMove(scene, command);
    case "place": return planPlace(scene, command);
    case "remove": return planRemove(scene, command.actor);
    case "enter": return planEnter(scene);
    case "budget": return planBudget(scene, command);
    case "teleport": return planTeleport(scene, command);
    case "push": return planPush(scene, command);
    case "gather": return planGather(scene, command);
    case "opening": return planOpening(scene, command.key, command.state);
    case "light": return planLight(scene, command.nodeId, command.state);
    case "reveal": return planReveal(scene, command.key, command.isRevealed);
    case "loot-place": return planPlaceLoot(scene, command);
    case "loot-change": return planChangeLoot(scene, command);
    case "loot-remove": return planRemoveLoot(scene, command.lootId);
    case "loot-take": return planTakeLoot(scene, command);
    case "loot-drop": return planDropLoot(scene, command);
    case "loot-give": return planGiveLoot(scene, command);
    case "loot-answer": return planAnswerLoot(scene, command);
    case "zone-cast": return planZoneCast(scene, command);
    case "zone-remove": return planZoneRemove(scene, command.zoneId);
    case "zone-show": return planZoneShow(scene, command);
    case "zone-move": return planZoneMove(scene, command);
  }
}

async function planPlace(scene: Scene, { actor: ref, goal }: Extract<WorldCommand, { kind: "place" }>): Promise<Planned> {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const known = findActor(scene, ref);
  const placed = known ?? (await findNewcomer(scene, ref));
  if (!placed) return refuse("gone");
  const body = findActorBody(placed.size);
  const surface = scene.space.findSurfaceNear(goal, 700);
  const at: Vec3Mm = [goal[0], surface ? Math.round(surface.y) : goal[1], goal[2]];
  if (!surface && !(known && (await findActorMoveStats(known)).speeds.fly)) return refuse("invalid");
  if (!scene.space.isBodyClear(at, body)) return refuse("invalid");
  if (isTaken(listOccupants(scene, known ?? null, true), at, body)) return refuse("occupied");
  const plan: Plan = { isHidden: placed.isHidden, owners: placed.ownerUserId === null ? [] : [placed.ownerUserId], apply: (tx) => placeActor(tx, scene, ref, at, surface?.supportId ?? null) };
  return ref.kind === "hero" && placed.ownerUserId !== null ? planTransfer(scene, { memberId: ref.memberId, userId: placed.ownerUserId, isHidden: placed.isHidden }, plan) : plan;
}

async function planTransfer(scene: Scene, hero: { memberId: number; userId: number; isHidden: boolean }, plan: Plan): Promise<Plan> {
  const playerScenes = await findPlayerScenes(scene.sessionId);
  const leftSceneId = playerScenes.get(hero.userId);
  if (leftSceneId === undefined || leftSceneId === scene.sceneId) return plan;
  return {
    ...plan, changesRoom: true,
    apply: async (tx) => {
      await plan.apply?.(tx);
      await bringPlayerAlong(tx, scene, hero, leftSceneId);
      return { message: "Гравець перейшов на цю сцену разом із героєм." };
    },
  };
}

/// Учасник гри, якого у світі ще немає: прихований лишається прихованим і з першої появи.
async function findNewcomer({ sessionId, sceneId }: Scene, ref: WorldActorRef): Promise<Pick<WorldActor, "isHidden" | "ownerUserId" | "size"> | null> {
  if (ref.kind === "hero") {
    const member = await prisma.gameSessionMember.findFirst({ where: { id: ref.memberId, gameSessionId: sessionId, persId: { not: null } }, select: { conditions: true, userId: true, pers: { select: { race: { select: { size: true } }, wildshapes: { where: { isActive: true }, select: { creatureKey: true, ruleset: true } } } } } });
    const form = member?.pers?.wildshapes[0];
    return member && { size: findActorSize(await loadRoomCreatures(form ? [form] : []), form, member.pers?.race.size[0]), isHidden: isTokenInvisible(member.conditions), ownerUserId: member.userId };
  }
  const creature = await prisma.gameMapCreature.findFirst({ where: { id: ref.creatureId, gameSceneId: sceneId, gameSessionId: sessionId }, select: { conditions: true, creatureKey: true, ruleset: true, tokenSize: true, controller: { select: { userId: true } } } });
  return creature && { size: findActorSize(await loadRoomCreatures([creature]), creature, undefined, creature.tokenSize), isHidden: isTokenInvisible(creature.conditions), ownerUserId: creature.controller?.userId ?? null };
}

const isTaken = (occupants: Occupant[], at: Vec3Mm, body: Occupant["body"]) =>
  occupants.some((other) => findFlatDistanceMm(other.at, at) < other.body.radius + body.radius && at[1] < other.at[1] + other.body.height && other.at[1] < at[1] + body.height);

function planRemove(scene: Scene, ref: WorldActorRef): Planned {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const actor = findActor(scene, ref);
  if (!actor) return refuse("gone");
  return {
    isHidden: actor.isHidden,
    apply: async (tx) => {
      await tx.gameWorldActor.delete({ where: { id: actor.id } });
      if (ref.kind === "hero") await tx.gameSceneHeroToken.deleteMany({ where: { sceneId: scene.sceneId, memberId: ref.memberId } });
      else await tx.gameMapCreature.updateMany({ where: { id: ref.creatureId }, data: { tokenX: null, tokenY: null } });
    },
  };
}

/// Гравець заводить у світ своїх героїв, майстер — партію, чиї гравці бачать цю сцену: решта грає деінде (Р85).
async function planEnter(scene: Scene): Promise<Planned> {
  const { sessionId, viewer, document, space, actors } = scene;
  const present = actors.flatMap((actor) => (actor.ref.kind === "hero" ? [actor.ref.memberId] : []));
  const absent = await prisma.gameSessionMember.findMany({
    where: { gameSessionId: sessionId, persId: { not: null }, id: { notIn: present }, ...IN_ACTIVE_PARTY, ...(viewer.isGm ? { role: { not: "GM" } } : { userId: viewer.userId }) },
    orderBy: { id: "asc" },
    select: { id: true, userId: true },
  });
  const playerScenes = viewer.isGm && absent.length ? await findPlayerScenes(sessionId) : null;
  const newcomers = absent.filter(({ userId }) => !playerScenes || playerScenes.get(userId) === scene.sceneId);
  if (absent.length && !newcomers.length) return { apply: async () => ({ message: "Гравці цих героїв на іншій сцені. «Поставити» переведе героя сюди разом із гравцем." }) };
  /// Прихованого тут не враховано навмисно: зсунуте місце виказало б його.
  const zones = document.nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use === "entrance");
  const spots = zones.flatMap((zone) => listEntranceSpots(zone, space, newcomers.length, actors.map((actor) => actor.at)));
  if (newcomers.length && spots.length < newcomers.length) return refuse("occupied");
  const arrivals = newcomers.map(({ id }, index) => ({ id, at: spots[index], supportId: space.findSurfaceNear(spots[index])?.supportId ?? null }));
  return {
    apply: async (tx) => {
      for (const { id, at, supportId } of arrivals) await placeActor(tx, scene, { kind: "hero", memberId: id }, at, supportId);
    },
  };
}

function planOpening(scene: Scene, key: string, state: "open" | "closed" | "barred"): Planned {
  const thing = findThing(scene, key);
  if (!thing || thing.kind === "light") return refuse("gone");
  if (!scene.viewer.isGm) {
    if (state === "barred") return refuse("forbidden");
    const refusal = refuseTouch(scene, thing);
    if (refusal) return refusal;
    if (isBarred(scene, key)) return refuse("locked");
  }
  const width = Math.max(thing.width, thing.depth);
  if (scene.actors.some((actor) => findDistanceMm(actor.at, thing.at) < width / 2 + findActorBody(actor.size).radius / 2)) return refuse("occupied");
  return { changeRuntime: (runtime) => ({ ...runtime, openings: { ...runtime.openings, [key]: state } }) };
}

const findThing = ({ document, runtime }: Pick<Scene, "document" | "runtime">, key: string) => listWorldThings(document.nodes, runtime).find((thing) => thing.key === key);
/// Засув гравцеві не показано: він дізнається про нього, лише взявшись за двері.
const isBarred = ({ whole, world }: Scene, key: string) => findThing({ document: whole, runtime: readWorldRuntime(world.runtime) }, key)?.state === "barred";

/// У бою до речей береться лише той, чий хід.
function refuseTouch(scene: Scene, thing: WorldThing): Refusal | null {
  const { viewer, combat, space, document, actors } = scene;
  const acting = actors.filter((actor) => canCommandActor(actor, viewer) && (!combat || isInTurn(scene, actor)));
  if (combat && !acting.length) return refuse("out_of_turn");
  const near = acting.filter(({ at, size }) => canTouchThing(space, document.nodes, thing, at, findActorBody(size)));
  if (!near.length) return refuse("too_far");
  const refusals = near.map((actor) => refuseIdle(scene, actor));
  return refusals.includes(null) ? null : refusals[0];
}

function planLight(scene: Scene, nodeId: string, state: "on" | "off"): Planned {
  const thing = findThing(scene, nodeId);
  if (thing?.kind !== "light") return refuse("gone");
  const refusal = scene.viewer.isGm ? null : refuseTouch(scene, thing);
  return refusal ?? { changeRuntime: (runtime) => ({ ...runtime, lights: { ...runtime.lights, [nodeId]: state } }) };
}

function planReveal(scene: Scene, key: string, isRevealed: boolean): Planned {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const isKnown = scene.document.nodes.some((node) => node.id === key || (node.kind === "wall" && node.openings.some((opening) => buildOpeningKey(node.id, opening.id) === key)));
  if (!isKnown) return refuse("gone");
  return {
    changeRuntime: (runtime) => {
      const others = runtime.revealed.filter((known) => known !== key);
      return { ...runtime, revealed: isRevealed ? [...others, key] : others };
    },
  };
}
