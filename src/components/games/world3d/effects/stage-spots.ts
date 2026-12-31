import type { Vector3 } from "three";
import type { BreathStep, CirclesStep, CloudStep, FigureStep, FlashStep, GrowthStep, PlatesStep, PropStep, ReactStep, RibbonStep, SkinStep, SparksStep, SurfaceStep, SwarmStep, TonguesStep, VortexStep, WashStep, BodyStep, DoubleStep, LiquidStep, RiftStep, SignStep, StructureStep, ThreadStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow } from "./effect-stage";

type Spot = { at: Vector3; when: number };

export const isWanted = ({ target }: EffectShow["marks"][number], when: "hit" | "miss" | undefined) => !when || (when === "miss") === (target?.outcome === "miss");

/// Де й коли відбувається крок: у руці, в осередку чи окремо на кожній цілі.
export function listSpots(show: EffectShow, { from, at, ...step }: BreathStep | CirclesStep | CloudStep | FigureStep | SparksStep | WashStep | FlashStep | VortexStep | SurfaceStep | TonguesStep | GrowthStep | SkinStep | PropStep | PlatesStep | SwarmStep | RibbonStep | ReactStep | BodyStep | ThreadStep | DoubleStep | LiquidStep | SignStep | RiftStep | StructureStep): Spot[] {
  const moment = (impactAt: number) => (from === "start" ? show.startAt : from === "flight" ? show.startAt + show.schedule.flightAt / 1000 : impactAt) + at / 1000;
  if (step.place === "targets") return show.marks.filter((mark) => isWanted(mark, step.when)).map((mark) => ({ at: mark.point, when: moment(mark.impactAt) }));
  if (step.when && show.marks.length && !show.marks.some((mark) => isWanted(mark, step.when))) return [];
  return [{ at: step.place === "center" ? show.center : step.place === "hand" ? show.from : show.origin, when: moment(show.startAt + show.schedule.impact / 1000) }];
}
