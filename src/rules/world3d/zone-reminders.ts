import { findActorBody } from "./actor-body";
import { listSamples } from "./movement/line";
import type { WorldActorView } from "./protocol";
import { findZoneRule, type ZoneMoment } from "./spells/zone-rules";
import { findDistanceMm, toMm, type Vec3Mm } from "./units";
import { isBodyInVolume, type SpellVolume } from "./volumes";
import { isSpreading, type SpreadSpace } from "./spread";
import { isBodyNearWall } from "./wall-volume";
import { moveZoneTo } from "./zone-move";
import { blockRays } from "./zone-space";
import type { ZoneView } from "./zones";

type RemindedActor = Pick<WorldActorView, "key" | "at" | "size" | "mode" | "revision" | "canMove" | "move">;
/// turnKey — чий зараз хід; null поза боєм.
export type ZoneMomentScene = { zones: readonly ZoneView[]; actors: readonly RemindedActor[]; turnKey: string | null };
export type ZoneReminder = { zoneId: number; spell: string; name: string; actorKey: string; moment: ZoneMoment };

const STEP_MM = 250;

/// Що трапилося між двома знімками світу. Наслідків не застосовує: нагадує тому, хто керує учасником, і тому, хто тримає зону, — кидок у нього.
/// shortcut: у бою з єдиним учасником хід переходить сам на себе й новий його початок не видно; дати ходу номер раунду, коли це комусь завадить.
export function listZoneReminders(before: ZoneMomentScene, after: ZoneMomentScene, space: SpreadSpace): ZoneReminder[] {
  const earlier = new Map(before.actors.map((actor) => [actor.key, actor]));
  const led = new Set(after.actors.flatMap(({ key, canMove }) => (canMove ? [key] : [])));
  const isTurnPassed = before.turnKey !== after.turnKey;
  const openSpace = blockRays(space, after.zones);
  return after.zones.flatMap((zone) => {
    const isAround = isSpreading(zone.ruleset, zone.spell);
    const { on, isOnGround } = findZoneRule(zone.ruleset, zone.spell) ?? { on: {}, isOnGround: false };
    if (!Object.keys(on).length) return [];
    const earlierZone = before.zones.find(({ id }) => id === zone.id);
    const wasThere = earlierZone !== undefined;
    const passed = earlierZone && on.swept !== undefined ? listPassedVolumes(earlierZone, zone) : [];
    return after.actors.flatMap((actor) => {
      if (!(led.has(actor.key) || (zone.ownerKey && led.has(zone.ownerKey))) || (isOnGround && actor.mode === "fly")) return [];
      const isIn = (at: Vec3Mm, nearFeet: number | undefined, volume = zone.volume) => nearFeet !== undefined && isNearZone(volume, { at, body: findActorBody(actor.size) }, nearFeet, openSpace, isAround);
      const previous = earlier.get(actor.key);
      const steps = wasThere && previous && previous.revision !== actor.revision ? listSteps(previous.at, actor) : [];
      const isMoved = steps.some((at) => isIn(at, on.move));
      const isEntered = previous !== undefined && !isIn(previous.at, on.enter) && steps.some((at) => isIn(at, on.enter));
      const moments: [ZoneMoment, boolean][] = [
        ["move", isMoved],
        ["enter", isEntered],
        ["swept", passed.length > 0 && !isIn(actor.at, on.swept, earlierZone?.volume) && passed.some((volume) => isIn(actor.at, on.swept, volume))],
        ["end", wasThere && isTurnPassed && before.turnKey === actor.key && isIn(actor.at, on.end)],
        ["start", isTurnPassed && after.turnKey === actor.key && isIn(actor.at, on.start)],
      ];
      return moments.flatMap(([moment, isNow]) => (isNow ? [{ zoneId: zone.id, spell: zone.spell, name: zone.name, actorKey: actor.key, moment }] : []));
    });
  });
}

/// Де зона побувала дорогою. Та, що ходить за заклиначем, рухом зони не є.
function listPassedVolumes(before: ZoneView, after: ZoneView): SpellVolume[] {
  if (after.anchorKey !== null || findDistanceMm(before.volume.origin, after.volume.origin) === 0) return [];
  return listSamples(before.volume.origin, after.volume.origin, STEP_MM).map((point) => moveZoneTo(before.volume, point));
}

function listSteps(from: Vec3Mm, { at, move }: RemindedActor): Vec3Mm[] {
  const points = move?.points.length ? move.points : [from, at];
  return points.slice(1).flatMap((point, index) => listSamples(points[index], point, STEP_MM));
}

/// Опис інколи діє й за межею зони: «за 10 футів від стіни», «за 5 футів від вихору».
function isNearZone(volume: SpellVolume, target: Parameters<typeof isBodyInVolume>[1], nearFeet: number, space: SpreadSpace, isAround: boolean): boolean {
  if (volume.shape === "wall") return isBodyNearWall(volume, target, toMm(nearFeet));
  return isBodyInVolume(nearFeet ? { ...volume, sizeFeet: volume.sizeFeet + nearFeet } : volume, target, space, isAround);
}

const MOMENT_TEXTS: Record<ZoneMoment, string> = { enter: "входить у зону", start: "починає хід у зоні", end: "закінчує хід у зоні", move: "рухається крізь зону", swept: "опиняється на шляху зони" };
export const describeReminder = ({ name, moment }: Pick<ZoneReminder, "name" | "moment">, actorName: string) => `${actorName} ${MOMENT_TEXTS[moment]} «${name}»`;
