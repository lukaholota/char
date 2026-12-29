import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findPassagePlace, findPassageTarget, findTrapEntry, findTrapRollKeys, isInWaitingTrap, listArmedTraps, listTraps, PASSAGE_USES, TRAP_STOP, tripTrap, type TrapView } from "@/rules/world3d/mechanisms";
import type { WorldNode, WorldRuntime, ZoneNode } from "@/rules/world3d/nodes";
import { isRevealed } from "@/rules/world3d/projection";
import { buildActorKey, type WorldActorRef, type WorldCommand } from "@/rules/world3d/protocol";
import { isInsideVolume } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { listSolidZones } from "@/rules/world3d/zone-space";
import type { WorldActor } from "@/server/db/game-world-actors";
import { loadShownSpace, readWorldRuntime, showWorld } from "@/server/db/game-world-documents";
import { findActor, isInTurn, listOccupants, placeActor, PlanRefusal, refuse, refuseIdle, toOccupant, type Plan, type Planned, type Scene, type Transaction } from "@/server/db/game-world-scene";
import { canCommandActor } from "@/server/db/game-worlds";

type CommandOf<Kind extends WorldCommand["kind"]> = Extract<WorldCommand, { kind: Kind }>;

const NOWHERE = "Зараз тут не пройти: по той бік нема куди стати";

const findZone = (nodes: readonly WorldNode[], id: string) => nodes.find((node): node is ZoneNode => node.kind === "zone" && node.id === id);

/// Зону гравець має бачити; куди вона веде, сервер бере з повного світу.
export function planPass(scene: Scene, { actor: ref, zoneId }: CommandOf<"pass">): Promise<Planned> | Planned {
  const { viewer, combat, document, whole } = scene;
  const actor = findActor(scene, ref);
  const passage = findZone(document.nodes, zoneId) && findZone(whole.nodes, zoneId);
  if (!actor || !passage || !PASSAGE_USES.some((use) => use === passage.use)) return refuse("gone");
  if (!canCommandActor(actor, viewer)) return refuse("forbidden");
  if (combat && !viewer.isGm && !isInTurn(scene, actor)) return refuse("out_of_turn");
  const refusal = refuseIdle(scene, actor) ?? refuseHeld(scene, actor);
  if (refusal) return refusal;
  if (!isInsideVolume(passage, actor.at)) return refuse("too_far");
  return passage.use === "exit" ? planExitRequest(scene, actor, passage) : planCrossing(scene, actor, passage);
}

/// Місце шукаємо в повному світі. Гравцеві відмова завжди та сама: інша виказала б, що там щось сховано.
function planCrossing(scene: Scene, actor: WorldActor, passage: ZoneNode): Planned {
  const { viewer, whole, world, document } = scene;
  const exit = findPassageTarget(passage, whole.nodes);
  if (!exit || (!viewer.isGm && exit.isSecret && !isRevealed(exit.id, readWorldRuntime(world.runtime)))) return refuse("blocked", NOWHERE);
  const hidden = scene.unseen.map((other) => toOccupant(other, actor.isAlly));
  const place = findPassagePlace(loadShownSpace(showWorld(world, whole, true)), exit, findActorBody(actor.size), [...listOccupants(scene, actor, actor.isAlly), ...hidden, ...listSolidZones(scene.everyZone)]);
  if (!place) return viewer.isGm ? refuse("occupied", `${actor.name}: по той бік немає вільного місця`) : refuse("blocked", NOWHERE);
  if (!viewer.isGm && place.supportId && !document.nodes.some(({ id }) => id === place.supportId)) return refuse("blocked", NOWHERE);
  return addTrap({ isHidden: actor.isHidden, apply: (tx) => placeActor(tx, scene, actor.ref, place.at, place.supportId) }, findSprungTrap(scene, actor, [actor.at, place.at]), actor);
}

/// Стіл не перемикається сам: прохання бачить лише майстер.
async function planExitRequest({ sessionId, sceneId, world }: Scene, actor: WorldActor, { id, target }: ZoneNode): Promise<Planned> {
  const goal = target && "scene" in target && target.scene !== sceneId ? await prisma.gameScene.findFirst({ where: { id: target.scene, sessionId }, select: { id: true } }) : null;
  if (!goal) return refuse("blocked", NOWHERE);
  const key = buildActorKey(actor.ref);
  const isAsked = readWorldRuntime(world.runtime).requests?.[key] === id;
  return {
    isHidden: true,
    changeRuntime: (runtime) => ({ ...runtime, requests: { ...runtime.requests, [key]: id } }),
    apply: async () => ({ message: isAsked ? "Майстер уже має ваше прохання" : "Прохання перейти надіслано майстрові" }),
  };
}

/// Прибирає всі прохання біля цього виходу: майстер відмовив або вже перевів гравців.
export function planPassClose({ viewer }: Scene, zoneId: string): Planned {
  if (!viewer.isGm) return refuse("forbidden");
  return { isHidden: true, changeRuntime: (runtime) => ({ ...runtime, requests: Object.fromEntries(Object.entries(runtime.requests ?? {}).filter(([, asked]) => asked !== zoneId)) }) };
}

/// Шкоду й стан майстер застосовує власними діями; тут лише те, що сталося із самою пасткою.
export function planTrap({ sessionId, viewer, whole, world, actors }: Scene, { zoneId, answer }: CommandOf<"trap">): Planned {
  if (!viewer.isGm) return refuse("forbidden");
  const trap = listTraps(whole.nodes, readWorldRuntime(world.runtime)).find(({ zone }) => zone.id === zoneId);
  if (!trap) return refuse("gone");
  const { state, callId } = trap;
  const isTimely = answer === "rearm" ? state !== "armed" : state === (answer === "show" ? "armed" : "waiting");
  if (!isTimely) return refuse("stale");
  return {
    isHidden: answer === "missed" || (answer === "rearm" && state !== "sprung"),
    /// Власник того, хто чекав, має почути, що чекати вже не треба.
    owners: actors.flatMap((actor) => (isHeldBy(trap, actor) ? actor.ownerUserId ?? [] : [])),
    ...(answer === "missed" && callId ? { apply: (tx) => refuseRolled(tx, sessionId, callId) } : {}),
    changeRuntime: (runtime): WorldRuntime => {
      const { [zoneId]: _answered, ...traps } = runtime.traps ?? {};
      return { ...runtime, traps: answer === "rearm" ? traps : { ...traps, [zoneId]: { state: answer === "missed" ? "missed" : "sprung" } } };
    },
  };
}

async function refuseRolled(tx: Transaction, sessionId: number, callId: string) {
  const roll = await tx.gameRollEvent.findFirst({ where: { gameSessionId: sessionId, idempotencyKey: findTrapRollKeys(callId) }, select: { id: true } });
  if (roll) throw new PlanRefusal("blocked", "Кидок пастки вже записано: натисніть «Застосувати» ще раз або зарядіть її знову");
  return {};
}

/// Пастки чигають на партію: вороги знають, де вони.
export const listTrapsFor = ({ whole, world }: Scene, { isAlly }: Pick<WorldActor, "isAlly">) => (isAlly ? listArmedTraps(whole.nodes, readWorldRuntime(world.runtime)) : []);
export const findSprungTrap = (scene: Scene, actor: WorldActor, points: readonly Vec3Mm[]) => findTrapEntry(points, listTrapsFor(scene, actor))?.trap ?? null;

/// Хто щойно зʼявився у світі, ззовні не заходив: досить, що його поставлено в пастку.
export const findTrapUnder = (scene: Scene, actor: Pick<WorldActor, "isAlly">, at: Vec3Mm) => listTrapsFor(scene, actor).find((trap) => isInsideVolume(trap, at)) ?? null;

/// Крок спиняється перед пасткою, тож досить бути і в списку її картки.
const isHeldBy = ({ zone, state, actors }: TrapView, { ref, isAlly, at }: WorldActor) =>
  isAlly && state === "waiting" && (actors.includes(buildActorKey(ref)) || isInsideVolume(zone, at));
export const isAwaitingGm = (nodes: readonly WorldNode[], runtime: WorldRuntime, actor: WorldActor) => listTraps(nodes, runtime).some((trap) => isHeldBy(trap, actor));

export const refuseHeld = ({ whole, world }: Scene, { isAlly, at }: WorldActor) =>
  isAlly && isInWaitingTrap(whole.nodes, readWorldRuntime(world.runtime), at) ? refuse("blocked", TRAP_STOP) : null;

/// findRef — уже після дії: прикликана істота дістає номер лише тоді.
export const callGm = (plan: Plan, trap: ZoneNode | null, findRef: () => WorldActorRef): Plan =>
  !trap ? plan : { ...plan, changeRuntime: (runtime) => tripTrap(plan.changeRuntime?.(runtime) ?? runtime, trap.id, buildActorKey(findRef()), randomUUID()) };

export const addTrap = (plan: Plan, trap: ZoneNode | null, { ref }: WorldActor): Plan =>
  !trap ? plan : {
    ...callGm(plan, trap, () => ref),
    apply: async (tx) => {
      const result = (await plan.apply?.(tx)) ?? {};
      return { ...result, message: [...new Set([result.message, TRAP_STOP])].filter(Boolean).join(". ") };
    },
  };
