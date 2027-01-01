import type { Vector3 } from "three";
import type { BreathStep, CirclesStep, CloudStep, FigureStep, FlashStep, GrowthStep, PlatesStep, PropStep, ReactStep, RibbonStep, SkinStep, SparksStep, SurfaceStep, SwarmStep, TonguesStep, VortexStep, WashStep, BodyStep, DoubleStep, LiquidStep, OmenStep, RiftStep, SignStep, StructureStep, ThreadStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow } from "./effect-stage";

type Spot = { at: Vector3; when: number };

export const isWanted = ({ target }: EffectShow["marks"][number], when: "hit" | "miss" | undefined) => !when || (when === "miss") === (target?.outcome === "miss");

/// Ближче за це — те саме тіло: кілька кидків у нього дають позначки поруч.
const SAME_BODY = 0.7;
/// Далі за це вогонь і розряд із цілі не перескакують.
const NEIGHBOUR_METERS = 4;

/// Груди тих, хто стоїть біля влученого, від найближчого.
export const listNeighbours = (show: EffectShow, struck: Vector3) => show.findNearby()
  .filter((spot) => spot.distanceTo(struck) > SAME_BODY && spot.distanceTo(struck) < NEIGHBOUR_METERS)
  .sort((left, right) => left.distanceTo(struck) - right.distanceTo(struck));

/// Де й коли відбувається крок: у руці, в осередку чи окремо на кожній цілі.
export function listSpots(show: EffectShow, { from, at, ...step }: BreathStep | CirclesStep | CloudStep | FigureStep | SparksStep | WashStep | FlashStep | VortexStep | SurfaceStep | TonguesStep | GrowthStep | SkinStep | PropStep | PlatesStep | SwarmStep | RibbonStep | ReactStep | BodyStep | ThreadStep | DoubleStep | LiquidStep | SignStep | RiftStep | StructureStep | OmenStep): Spot[] {
  const moment = (impactAt: number) => (from === "start" ? show.startAt : from === "flight" ? show.startAt + show.schedule.flightAt / 1000 : impactAt) + at / 1000;
  if (step.place === "targets" && step.isNearby) return show.findNearby().map((spot) => ({ at: spot, when: moment(show.startAt + show.schedule.impact / 1000) }));
  if (step.place === "targets") return show.marks.filter((mark) => isWanted(mark, step.when)).map((mark) => ({ at: mark.point, when: moment(mark.impactAt) }));
  if (step.when && show.marks.length && !show.marks.some((mark) => isWanted(mark, step.when))) return [];
  return [{ at: step.place === "center" ? show.center : step.place === "hand" ? show.from : show.origin, when: moment(show.startAt + show.schedule.impact / 1000) }];
}
