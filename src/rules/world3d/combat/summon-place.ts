import { findActorBody, findEyePoint } from "../actor-body";
import type { Obstacle } from "../movement/crowd";
import { checkTeleport, type StandingPlace } from "../movement/place";
import type { PathFailure } from "../path";
import type { WorldActorView } from "../protocol";
import { isBodyInView } from "../sight/low-things";
import { BLOCKS_EFFECT } from "../solids";
import type { Body, WorldSpace } from "../space";
import type { SpellSpatialProfile } from "../spells/spatial-profile";
import { toMm, type Vec3Mm } from "../units";
import { isBodyInSight } from "../volumes";
import { blockRays, type ZoneShape } from "../zone-space";

export type SummonAim = {
  caster: Pick<WorldActorView, "at" | "size">; body: Body; goal: Vec3Mm;
  profile: Pick<SpellSpatialProfile, "rangeFeet" | "blockedBy">; occupants: readonly Obstacle[]; zones: readonly ZoneShape[];
};
export type SummonCheck = { ok: true; place: StandingPlace } | { ok: false; reason: PathFailure; text: string };

export const UNSEEN_PLACE = "Цього місця не видно";
export const NO_ROOM = "Тут істота не поміститься";

/// Чи стане тут прикликана істота. Дальність міряємо від заклинача, як у перенесення; сервер і приціл питають те саме.
export function checkSummon(space: WorldSpace, { caster, body, goal, profile, occupants, zones }: SummonAim): SummonCheck {
  const check = checkTeleport(space, caster.at, goal, body, toMm(profile.rangeFeet), occupants);
  if (!check.ok) return { ...check, text: check.reason === "out_of_range" ? `Задалеко: дальність ${profile.rangeFeet} фт` : NO_ROOM };
  const rays = blockRays(space, zones);
  const viewer = { at: caster.at, body: findActorBody(caster.size) };
  const target = { at: check.place.at, body };
  if (profile.blockedBy.includes("sight") && !isBodyInView(rays, viewer, target)) return { ok: false, reason: "blocked", text: UNSEEN_PLACE };
  return isBodyInSight(rays, findEyePoint(viewer.at, viewer.body), target, BLOCKS_EFFECT) ? check : { ok: false, reason: "blocked", text: "Між заклиначем і цим місцем суцільна перешкода" };
}
