import { findActorBody } from "@/rules/world3d/actor-body";
import type { PlayedWorld } from "@/rules/world3d/combat/hidden-groups";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldActorMove } from "@/rules/world3d/protocol";
import { buildWorldSight, cutHiddenStart, findCarriedLamp, type SightEye, type WorldSightView } from "@/rules/world3d/sight/sight";
import { findDragMm } from "@/rules/world3d/turn";
import { findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import { listSightWalls, type ZoneShape } from "@/rules/world3d/zone-space";
import type { WorldActor } from "@/server/db/game-world-actors";
import { digest, loadShownSpace, readWorldRuntime, remember, showWorld, type WorldRow } from "@/server/db/game-world-documents";
import { findSheetDarkvisions, type SheetStamps } from "@/server/db/game-world-hero-sheets";

const LOOK_STEP_MM = 1000;
/// Тримаємо лише відповіді «видно чи ні», не сам простір світу: памʼять обмежена числом, а незмінену сцену вдруге не рахуємо.
const KEPT_SIGHTS = 64;
const KEPT_PLACES = 2000;
const answers = new Map<string, Map<string, boolean>>();
export type SeesActorAt = (actor: Pick<WorldActor, "ownerUserId" | "size">, at: Vec3Mm) => boolean;
export type PlayerSight = { seesAt: SeesActorAt; seesZone(zone: ZoneShape): boolean };
export const OPEN_SIGHT: PlayerSight = { seesAt: () => true, seesZone: () => true };

/// Чого не бачать очі героїв, того немає й у відповіді: інакше позиції за стіною читались би просто з мережі.
export async function findPlayerSight(userId: number, world: WorldRow, document: PlayedWorld, actors: readonly WorldActor[], zones: readonly ZoneShape[] = [], stamps?: SheetStamps): Promise<PlayerSight> {
  const eyes = listEyeActors(actors, userId);
  const isOwn = ({ ownerUserId }: Pick<WorldActor, "ownerUserId">) => ownerUserId === userId;
  if (!eyes.length) return { seesAt: isOwn, seesZone: () => false };
  const look = describeLook(world, eyes, actors, zones, await findEyeDarkvisions(eyes, stamps));
  const isSeen = rememberSight(look, () => buildLookSight(world, document, look));
  return {
    seesAt: (actor, at) => isOwn(actor) || isSeen(`${at}|${actor.size}`, (sight) => sight.isBodySeen({ at, body: findActorBody(actor.size) })),
    seesZone: ({ spell, ruleset, volume }) => isSeen(digest([spell, ruleset, volume]), (sight) => sight.isZoneSeen({ spell, ruleset, volume })),
  };
}

export const findEyeDarkvisions = (eyes: readonly WorldActor[], stamps?: SheetStamps) => findSheetDarkvisions(eyes.flatMap(({ row }) => row.member?.persId ?? []), stamps);

/// Усе, від чого залежить зір: світ, його стан, очі, світло в руках і зони, що спиняють погляд.
export type PlayerLook = ReturnType<typeof describeLook>;

export function describeLook(world: WorldRow, eyes: readonly WorldActor[], actors: readonly WorldActor[], zones: readonly ZoneShape[], darkvision: ReadonlyMap<number, number>) {
  const carried = actors.flatMap((actor) => {
    const { lightBrightFeet, lightDimFeet } = actor.row.token;
    return lightBrightFeet + lightDimFeet > 0 ? [findCarriedLamp(findTarget(actor), { brightFeet: lightBrightFeet, dimFeet: lightDimFeet })] : [];
  });
  const looking = eyes.map((actor): SightEye => ({
    ...findTarget(actor),
    /// Поправка майстра на токені переважає зір з листа — як на пласкій мапі.
    darkvisionFeet: actor.row.token.darkvisionFeet ?? darkvision.get(actor.row.member?.persId ?? 0) ?? 0,
    isBlinded: actor.conditions.includes("blinded"),
    isProne: actor.conditions.includes("prone"),
  }));
  const murk = listSightWalls(zones).map(({ spell, ruleset, volume }) => ({ spell, ruleset, volume }));
  return [world.id, world.publishedRevision, readWorldRuntime(world.runtime), looking, carried, murk] as const;
}

export const buildLookSight = (world: WorldRow, document: PlayedWorld, [, , runtime, eyes, carried, zones]: PlayerLook): WorldSightView =>
  buildWorldSight({ space: loadShownSpace(showWorld(world, document, true)), document, runtime, carried, eyes, zones });

/// Ключ — усе, від чого залежить зір, тож двом глядачам відповідь спільна лише тоді, коли вони дивляться тими самими очима на той самий світ.
function rememberSight(source: readonly unknown[], build: () => WorldSightView): (key: string, look: (sight: WorldSightView) => boolean) => boolean {
  const seen = remember(answers, digest(source), () => new Map<string, boolean>(), KEPT_SIGHTS);
  let sight: WorldSightView | undefined;
  return (key, look) => remember(seen, key, () => look((sight ??= build())), KEPT_PLACES);
}

const findTarget = ({ at, size }: WorldActor) => ({ at, body: findActorBody(size) });

/// Гравець без героя у сцені дивиться очима партії; коли немає й партії, чужих не видно.
export function listEyeActors(actors: readonly WorldActor[], userId: number): WorldActor[] {
  const heroes = actors.filter(({ ref }) => ref.kind === "hero");
  const own = heroes.filter(({ ownerUserId }) => ownerUserId === userId);
  return own.length ? own : heroes;
}

/// Шлях показуємо звідти, де учасника вперше видно, і рівно стільки часу, скільки лишилося йти.
export function cutUnseenStart(move: WorldActorMove, isSeen: (at: Vec3Mm) => boolean, nodes: readonly WorldNode[] = []): WorldActorMove | null {
  const whole = splitSteps(move.points);
  const points = cutHiddenStart(whole, isSeen);
  if (points.length === whole.length) return move;
  if (points.length < 2) return null;
  const measureTime = (part: Vec3Mm[]) => measureLength(part) + findDragMm({ points: part, mode: move.mode }, nodes);
  const hiddenMs = move.durationMs * (1 - measureTime(points) / measureTime(whole));
  return { ...move, points, durationMs: Math.round(move.durationMs - hiddenMs), ageMs: Math.max(0, Math.round(move.ageMs - hiddenMs)) };
}

const measureLength = (points: readonly Vec3Mm[]) => points.slice(1).reduce((sum, point, index) => sum + findDistanceMm(points[index], point), 0);

export function splitSteps(points: readonly Vec3Mm[]): Vec3Mm[] {
  return points.flatMap((to, index): Vec3Mm[] => {
    const from = points[index - 1];
    if (!from) return [to];
    const steps = Math.max(1, Math.ceil(findDistanceMm(from, to) / LOOK_STEP_MM));
    return Array.from({ length: steps }, (_, step) => {
      const share = (step + 1) / steps;
      const mix = (axis: 0 | 1 | 2) => Math.round(from[axis] + (to[axis] - from[axis]) * share);
      return [mix(0), mix(1), mix(2)];
    });
  });
}
