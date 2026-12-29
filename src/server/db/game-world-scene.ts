import { Prisma } from "@prisma/client";
import { clampTokenPosition } from "@/rules/game-map";
import { clampElevationFeet } from "@/rules/token-elevation";
import { findActorBody } from "@/rules/world3d/actor-body";
import type { PlayedWorld } from "@/rules/world3d/combat/hidden-groups";
import { WORLD_LIMITS, type WorldDocument, type WorldRuntime } from "@/rules/world3d/nodes";
import type { Occupant } from "@/rules/world3d/path";
import { buildActorKey, refuseCommand, type WorldActorRef, type WorldRefusal, type WorldReply } from "@/rules/world3d/protocol";
import type { WorldSpace } from "@/rules/world3d/space";
import { canAct, type TurnSpend } from "@/rules/world3d/turn";
import { toFeet, type Vec3Mm } from "@/rules/world3d/units";
import type { WorldActor } from "@/server/db/game-world-actors";
import type { WorldRow } from "@/server/db/game-world-documents";
import type { SeesActorAt } from "@/server/db/game-world-sight";
import type { WorldZone } from "@/server/db/game-world-zones";
import { isActorTurn, type WorldCombat, type WorldViewer } from "@/server/db/game-worlds";

export type Transaction = Prisma.TransactionClient;
/// document, runtime, space, actors, zones і geometryKey — те, що видно глядачеві (Р100): правила команд читають лише їх.
/// whole — повний світ для зору й засувів, unseen — приховані від глядача для перевірки місця, де він стане, everyZone — усі зони, щоб побачити чужу зміну.
export type Scene = {
  sessionId: number; sceneId: number; viewer: WorldViewer; world: WorldRow; combat: WorldCombat | null;
  geometryKey: string; document: WorldDocument; runtime: WorldRuntime; space: WorldSpace; actors: WorldActor[];
  zones: WorldZone[]; seesAt: SeesActorAt; whole: PlayedWorld; unseen: WorldActor[]; everyZone: WorldZone[];
};
export type PlanResult = Pick<Extract<WorldReply, { ok: true }>, "move" | "push" | "message">;
/// changeRuntime дістає повний стан, прочитаний під замком: проєкція гравця затерла б приховані ключі.
/// outcome — кінець і ціна: переплановане після чужої дії записуємо, лише коли вони ті самі.
/// journal — рядок у журнал кімнати, коли дію записано.
/// owners — кому, крім майстра, сказати про прихованого, якого в scene.actors ще немає.
export type Plan = { apply?: (tx: Transaction) => Promise<PlanResult | void>; changeRuntime?: (runtime: WorldRuntime) => WorldRuntime; outcome?: string; isHidden?: boolean; owners?: number[]; changesRoom?: boolean; journal?: { text: string; isForGm: boolean } };
export type Refusal = Extract<WorldReply, { ok: false }>;
export type Planned = Plan | Refusal;

export const refuse = (reason: WorldRefusal, message?: string): Refusal => ({ ...(refuseCommand(reason) as Refusal), ...(message ? { message } : {}) });
/// Відмова посеред запису: транзакція відкочується, гравець дістає причину.
export class PlanRefusal extends Error {
  readonly refusal: Refusal;
  constructor(reason: WorldRefusal, message?: string) {
    super(reason);
    this.refusal = refuse(reason, message);
  }
}

export const refuseHelpless = ({ name }: WorldActor) => refuse("blocked", `${name} зараз не може діяти`);
/// Тіло без свідомості переносить лише майстер.
export const refuseDown = ({ viewer }: Pick<Scene, "viewer">, actor: WorldActor) => (!viewer.isGm && actor.isDown ? refuseHelpless(actor) : null);
/// Те саме для дій: на них не здатен і той, хто при хітах, але паралізований чи приголомшений.
export const refuseIdle = ({ viewer }: Pick<Scene, "viewer">, actor: WorldActor) => (!viewer.isGm && (actor.isDown || !canAct(actor.conditions)) ? refuseHelpless(actor) : null);

export const findActor = (scene: Scene, ref: WorldActorRef) => scene.actors.find((actor) => buildActorKey(actor.ref) === buildActorKey(ref));
export const toOccupant = ({ at, size, isAlly, conditions }: Pick<WorldActor, "at" | "size" | "isAlly" | "conditions">, isMoverAlly: boolean): Occupant =>
  ({ at, body: findActorBody(size), isHostile: isAlly !== isMoverAlly, isIncapacitated: !canAct(conditions) });
export const listOccupants = (scene: Scene, mover: WorldActor | null, isMoverAlly: boolean): Occupant[] =>
  scene.actors.filter((actor) => actor !== mover).map((actor) => toOccupant(actor, isMoverAlly));
export const isInTurn = ({ combat }: Scene, actor: WorldActor) => combat !== null && isActorTurn(actor, combat);

export const toColumns = ([xMm, yMm, zMm]: Vec3Mm) => ({ xMm: Math.round(xMm), yMm: Math.round(yMm), zMm: Math.round(zMm) });
export const toTurnColumns = ({ turnKey }: WorldCombat, { spentMm, dashes }: TurnSpend) => ({ turnKey, turnSpentMm: spentMm, turnDashes: dashes });

export async function placeActor(tx: Transaction, { world, sceneId }: Scene, ref: WorldActorRef, at: Vec3Mm, supportId: string | null): Promise<void> {
  const place = { ...toColumns(at), supportId, moveMode: supportId ? "walk" : "fly", lastMove: Prisma.DbNull, updatedAt: new Date() };
  const owner = ref.kind === "hero" ? { memberId: ref.memberId } : { creatureId: ref.creatureId };
  const where = ref.kind === "hero" ? { worldId_memberId: { worldId: world.id, memberId: ref.memberId } } : { worldId_creatureId: { worldId: world.id, creatureId: ref.creatureId } };
  await tx.gameWorldActor.upsert({ where, create: { worldId: world.id, ...owner, ...place }, update: { ...place, revision: { increment: 1 } } });
  await projectToken(tx, sceneId, ref, at);
}

export function buildTokenPlace(at: Vec3Mm) {
  const token = clampTokenPosition({ x: 0.5 + at[0] / (2 * WORLD_LIMITS.reachMm), y: 0.5 + at[2] / (2 * WORLD_LIMITS.reachMm) });
  return { tokenX: token.x, tokenY: token.y, elevationFeet: clampElevationFeet(toFeet(at[1])) };
}

/// Бій, цілі й список істот читають токен: його частки мапи — проєкція місця у світі (Р94).
export async function projectToken(tx: Transaction, sceneId: number, ref: WorldActorRef, at: Vec3Mm): Promise<void> {
  const data = buildTokenPlace(at);
  if (ref.kind === "creature") await tx.gameMapCreature.update({ where: { id: ref.creatureId }, data });
  else await tx.gameSceneHeroToken.upsert({ where: { sceneId_memberId: { sceneId, memberId: ref.memberId } }, create: { sceneId, memberId: ref.memberId, ...data }, update: data });
}
