import type { Occupant, PathFailure } from "../path";
import { BLOCKS_MOVE } from "../solids";
import { isSteep, STEP_UP_MM, SWIM_DEPTH_MM, type Body, type Surface, type WorldSpace } from "../space";
import { findDistanceMm, findFlatDistanceMm, roundVec, toShownFeet, type Vec3Mm } from "../units";
import { isTaken, type MoveZone, type Obstacle } from "./crowd";
import { measureLength } from "./line";
import { findTouch, listSlideFootholds, type Foothold } from "./slide";

export type StandingPlace = { at: Vec3Mm; supportId: string };
export type PlaceCheck = { ok: true; place: StandingPlace } | { ok: false; reason: PathFailure };

const RING_MM = 250;
const CHEST_SHARE = 0.6;
const PUSH_STEP_MM = 125;
/// Дорогу зʼїзду зберігаємо кожні пів метра.
const TRAIL_STEPS = 4;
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
  for (const point of listRingPoints(near, reachMm)) {
    const check = checkPlace(space, point, body, occupants);
    if (check.ok && space.isRayClear([near[0], chest, near[2]], [point[0], chest, point[2]], BLOCKS_MOVE)) return check.place;
  }
  return null;
}

/// Коли середина сама в камені, промінь із неї не вийде нікуди: беремо найближче вільне місце навколо. Межі тримає той, хто кличе.
export function findPlaceAroundSolid(space: WorldSpace, near: Vec3Mm, body: Body, occupants: readonly Obstacle[], reachMm: number): StandingPlace | null {
  const chest = near[1] + body.height * CHEST_SHARE;
  if (space.isRayClear([near[0], chest, near[2]], [near[0], chest + 1, near[2]], BLOCKS_MOVE)) return null;
  for (const point of listRingPoints(near, reachMm)) {
    const check = checkPlace(space, point, body, occupants);
    if (check.ok) return check.place;
  }
  return null;
}

/// Скільки майстрові можна промахнутися: фігура стане на найближче вільне місце поруч, а не впаде з руки в нікуди.
const SETTLE_REACH_MM = 1524;
const DROP_REACH_MM = 700;
export type PlaceProblem = "invalid" | "blocked" | "occupied";
export const PLACE_PROBLEMS: Record<PlaceProblem, string> = {
  invalid: "Тут немає рівної опори — оберіть підлогу чи землю",
  blocked: "Тут затісно: заважає стіна чи річ. Оберіть просторіше місце",
  occupied: "Тут уже хтось стоїть — оберіть вільне місце поруч",
};

/// Куди стане фігура, яку відпустили над точкою. Сервер і рука майстра рахують однаково.
export function settlePlace(space: WorldSpace, goal: Vec3Mm, body: Body, occupants: readonly Obstacle[] = []): { ok: true; place: StandingPlace } | { ok: false; reason: PlaceProblem } {
  const surface = space.findSurfaceNear(goal, DROP_REACH_MM);
  if (!surface) return { ok: false, reason: "invalid" };
  const at: Vec3Mm = [goal[0], surface.y, goal[2]];
  const place = findFreePlace(space, at, body, occupants, SETTLE_REACH_MM) ?? findPlaceAroundSolid(space, at, body, occupants, SETTLE_REACH_MM);
  if (place) return { ok: true, place };
  return { ok: false, reason: occupants.length && settlePlace(space, goal, body).ok ? "occupied" : "blocked" };
}

function* listRingPoints([x, y, z]: Vec3Mm, reachMm: number): Generator<Vec3Mm> {
  for (let ring = RING_MM; ring <= reachMm; ring += RING_MM) {
    const count = Math.ceil((2 * Math.PI * ring) / (RING_MM * 2));
    for (let index = 0; index < count; index += 1) {
      const turn = (index / count) * 2 * Math.PI;
      yield [x + Math.sin(turn) * ring, y, z + Math.cos(turn) * ring];
    }
  }
}

export type Fall = StandingPlace & { fallMm: number; dice: number };

/// Найближче внизу місце, де можна стояти, і скільки к6 коштує дорога туди: по одному за кожні 10 футів, не більше 20.
export function findFall(space: WorldSpace, point: Vec3Mm): Fall | null {
  const touch = findTouch(space, point, STEP_UP_MM, space.listSurfaces(point[0], point[2]));
  return touch && measureFall(point, touch);
}

/// Те саме для тіла, що падає насправді: крутий схил чи дах його теж спиняє.
export function findCrash(space: WorldSpace, point: Vec3Mm): Fall | null {
  const touch = findTouch(space, point, STEP_UP_MM);
  return touch && measureFall(point, touch);
}

/// Падіння у воду міряємо до її поверхні, а не до глибини, на якій тіло плаває.
function measureFall(point: Vec3Mm, { surface }: Foothold): Fall {
  const fallMm = Math.max(0, Math.round(point[1] - surface.y - (surface.isDeep ? SWIM_DEPTH_MM : 0)));
  return { ...toStanding(point, surface), fallMm, dice: Math.min(MAX_FALL_DICE, Math.floor(toShownFeet(fallMm) / FALL_DIE_FEET)) };
}

/// edge — де скінчився сам поштовх; points — дорога звідти: падіння й зʼїзд крутим схилом до at. supportId null — тіло лишилося в повітрі чи у воді.
export type Push = Omit<Fall, "supportId"> & { supportId: string | null; edge: Vec3Mm; points: Vec3Mm[]; slideMm: number; movedMm: number; stoppedBy: "wall" | "actor" | null };

/// Хто летить чи пливе, після поштовху лишається там, де той скінчився.
export const stayAtEdge = (push: Push, from: Vec3Mm): Push => ({ ...push, at: push.edge, supportId: null, points: [push.edge], movedMm: Math.round(findFlatDistanceMm(from, push.edge)), fallMm: 0, dice: 0, slideMm: 0 });

/// Штовхання йде по прямій, доки не впреться; з краю тіло летить далі рівно, падає, а з крутого схилу ще й зʼїжджає.
export function findPushEnd(space: WorldSpace, from: Vec3Mm, [dx, dz]: readonly [number, number], distanceMm: number, body: Body, occupants: readonly Obstacle[] = []): Push | null {
  const length = Math.hypot(dx, dz) || 1;
  const walls = occupants.filter((other): other is MoveZone => "isIn" in other);
  const people = occupants.filter((other): other is Occupant => !("isIn" in other));
  const start = space.findSurfaceNear(from);
  let at = from;
  let ledge: Pick<Push, "at" | "supportId"> = { at: from, supportId: start?.supportId ?? null };
  /// Плавець падає від поверхні свого плеса, а не від глибини, на якій тримається.
  let isAfloat = start?.isDeep;
  let stoppedBy: Push["stoppedBy"] = null;
  for (let moved = Math.min(PUSH_STEP_MM, distanceMm); moved > 0; moved = moved < distanceMm ? Math.min(moved + PUSH_STEP_MM, distanceMm) : 0) {
    const ahead: Vec3Mm = [from[0] + (dx / length) * moved, at[1], from[2] + (dz / length) * moved];
    const support = space.findSurfaceNear(ahead);
    const next: Vec3Mm = [ahead[0], support?.y ?? at[1], ahead[2]];
    stoppedBy = !space.isBodyClear(next, body) || isTaken(next, body, walls) ? "wall" : isTaken(next, body, people) && findNearestGap(next, people) < findNearestGap(at, people) ? "actor" : null;
    if (stoppedBy) break;
    at = next;
    if (!support) continue;
    isAfloat = support.isDeep;
    ledge = toStanding(at, support);
  }
  const touch = findTouch(space, at, STEP_UP_MM);
  if (!touch) return null;
  const landing = landAfterPush(space, at, touch, body, occupants);
  /// Унизу тілу ніде вміститись, хоч би й поруч: у таку щілину воно не провалиться, його тримає край.
  if (!landing) return { ...ledge, edge: roundVec(at), points: [ledge.at], slideMm: 0, fallMm: 0, dice: 0, movedMm: Math.round(findFlatDistanceMm(from, ledge.at)), stoppedBy: stoppedBy ?? "wall" };
  const { fallMm, dice } = measureFall(isAfloat ? [at[0], at[1] + SWIM_DEPTH_MM, at[2]] : at, touch);
  return { ...landing, fallMm, dice, movedMm: Math.round(findFlatDistanceMm(from, at)), stoppedBy };
}

function landAfterPush(space: WorldSpace, from: Vec3Mm, touch: Foothold, body: Body, occupants: readonly Obstacle[]): Pick<Push, "at" | "supportId" | "edge" | "points" | "slideMm"> | null {
  const isAbove = from[1] > touch.surface.y;
  const edge = isAbove ? roundVec(from) : touch.at;
  const slide = isSteep(touch.surface) ? listSlideFootholds(space, touch, body, occupants) : [touch];
  const bottom = slide[slide.length - 1];
  const steps = slide.map(({ at }) => at);
  const slideMm = Math.round(measureLength(steps));
  /// Хто нікуди не падав, лишається де був, навіть упритул до того, з ким уже стояв.
  const hasLanded = steps.length > 1 || roundVec(from)[1] !== touch.at[1];
  /// Унизу хтось стоїть чи надто тісно: тіло виносить на найближче вільне місце.
  const free = hasLanded && (!space.isBodyClear(bottom.at, body) || isTaken(bottom.at, body, occupants)) ? findFreePlace(space, bottom.at, body, occupants) : bottom.surface;
  if (!free) return null;
  if ("at" in free) steps.push(free.at);
  const at = steps[steps.length - 1];
  const trail = steps.filter((step, index) => index % TRAIL_STEPS === 0 || step === at);
  return { at, supportId: free.supportId, edge, points: isAbove ? [edge, ...trail] : trail, slideMm };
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
