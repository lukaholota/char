import type { Occupant, PathFailure } from "../path";
import { BLOCKS_MOVE } from "../solids";
import { STEP_UP_MM, type Body, type Surface, type WorldSpace } from "../space";
import { findDistanceMm, findFlatDistanceMm, roundVec, toShownFeet, type Vec3Mm } from "../units";
import { isTaken, type MoveZone, type Obstacle } from "./crowd";

export type StandingPlace = { at: Vec3Mm; supportId: string };
export type PlaceCheck = { ok: true; place: StandingPlace } | { ok: false; reason: PathFailure };

const RING_MM = 250;
const CHEST_SHARE = 0.6;
const PUSH_STEP_MM = 125;
const FALL_DIE_FEET = 10;
const MAX_FALL_DICE = 20;

const toStanding = ([x, , z]: Vec3Mm, surface: Surface): StandingPlace => ({ at: roundVec([x, surface.y, z]), supportId: surface.supportId });

/// Чи поміститься тіло там, куди його ставлять: майстер, телепорт, прикликання.
export function checkPlace(space: WorldSpace, point: Vec3Mm, body: Body, occupants: readonly Obstacle[] = [], reach = STEP_UP_MM): PlaceCheck {
  const surface = space.findSurfaceNear(point, reach);
  if (!surface) return { ok: false, reason: "invalid" };
  const place = toStanding(point, surface);
  return space.isBodyClear(place.at, body) && !isTaken(place.at, body, occupants) ? { ok: true, place } : { ok: false, reason: "blocked" };
}

export function checkTeleport(space: WorldSpace, from: Vec3Mm, goal: Vec3Mm, body: Body, rangeMm: number, occupants: readonly Obstacle[] = []): PlaceCheck {
  const check = checkPlace(space, goal, body, occupants);
  return check.ok && findDistanceMm(from, check.place.at) > rangeMm ? { ok: false, reason: "out_of_range" } : check;
}

/// Найближче вільне місце в тій самій кімнаті, від середини до країв.
export function findFreePlace(space: WorldSpace, near: Vec3Mm, body: Body, occupants: readonly Obstacle[] = [], reachMm = 4000): StandingPlace | null {
  const here = checkPlace(space, near, body, occupants);
  if (here.ok) return here.place;
  const chest = near[1] + body.height * CHEST_SHARE;
  for (let ring = RING_MM; ring <= reachMm; ring += RING_MM) {
    const count = Math.ceil((2 * Math.PI * ring) / (RING_MM * 2));
    for (let index = 0; index < count; index += 1) {
      const turn = (index / count) * 2 * Math.PI;
      const point: Vec3Mm = [near[0] + Math.sin(turn) * ring, near[1], near[2] + Math.cos(turn) * ring];
      const check = checkPlace(space, point, body, occupants);
      if (check.ok && space.isRayClear([near[0], chest, near[2]], [point[0], chest, point[2]], BLOCKS_MOVE)) return check.place;
    }
  }
  return null;
}

export type Fall = StandingPlace & { fallMm: number; dice: number };

/// Куди впаде тіло без опори й скільки к6 воно зазнає: по одному за кожні 10 футів, не більше 20.
export function findFall(space: WorldSpace, point: Vec3Mm): Fall | null {
  const below = space.listSurfaces(point[0], point[2]).filter((surface) => surface.y <= point[1] + STEP_UP_MM);
  if (!below.length) return null;
  const surface = below.reduce((highest, candidate) => (candidate.y > highest.y ? candidate : highest));
  const fallMm = Math.max(0, Math.round(point[1] - surface.y));
  return { ...toStanding(point, surface), fallMm, dice: Math.min(MAX_FALL_DICE, Math.floor(toShownFeet(fallMm) / FALL_DIE_FEET)) };
}

export type Push = Fall & { movedMm: number; stoppedBy: "wall" | "actor" | null };

/// Штовхання йде по прямій, доки не впреться; з краю тіло летить далі рівно й падає вкінці.
export function findPushEnd(space: WorldSpace, from: Vec3Mm, [dx, dz]: readonly [number, number], distanceMm: number, body: Body, occupants: readonly Obstacle[] = []): Push | null {
  const length = Math.hypot(dx, dz) || 1;
  const walls = occupants.filter((other): other is MoveZone => "isIn" in other);
  const people = occupants.filter((other): other is Occupant => !("isIn" in other));
  let at = from;
  let stoppedBy: Push["stoppedBy"] = null;
  for (let moved = Math.min(PUSH_STEP_MM, distanceMm); moved > 0; moved = moved < distanceMm ? Math.min(moved + PUSH_STEP_MM, distanceMm) : 0) {
    const ahead: Vec3Mm = [from[0] + (dx / length) * moved, at[1], from[2] + (dz / length) * moved];
    const next: Vec3Mm = [ahead[0], space.findSurfaceNear(ahead)?.y ?? at[1], ahead[2]];
    stoppedBy = !space.isBodyClear(next, body) || isTaken(next, body, walls) ? "wall" : isTaken(next, body, people) && findNearestGap(next, people) < findNearestGap(at, people) ? "actor" : null;
    if (stoppedBy) break;
    at = next;
  }
  const fall = findFall(space, at);
  return fall && { ...fall, movedMm: Math.round(findFlatDistanceMm(from, at)), stoppedBy };
}

const findNearestGap = (point: Vec3Mm, people: readonly Occupant[]) => Math.min(...people.map((other) => findFlatDistanceMm(point, other.at)));

export type GroupMember = { key: string; from: Vec3Mm; body: Body };

/// Загін стає навколо мети: ближчі до неї обирають першими, більші — раніше за менших, свої старі місця вважаються вільними.
export function findGroupPlaces(space: WorldSpace, goal: Vec3Mm, members: readonly GroupMember[], outsiders: readonly Obstacle[] = []): Map<string, StandingPlace> {
  const places = new Map<string, StandingPlace>();
  const settled: Obstacle[] = [...outsiders];
  const ordered = [...members].sort((a, b) => b.body.radius - a.body.radius || findDistanceMm(a.from, goal) - findDistanceMm(b.from, goal));
  for (const { key, body } of ordered) {
    const place = findFreePlace(space, goal, body, settled, 6000);
    if (!place) continue;
    places.set(key, place);
    settled.push({ at: place.at, body, isHostile: false });
  }
  return places;
}
