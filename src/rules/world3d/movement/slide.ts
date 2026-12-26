import { BLOCKS_MOVE } from "../solids";
import { findSlopeAllowance, isSteep, STEP_UP_MM, type Body, type Surface, type WorldSpace } from "../space";
import { roundVec, type Vec3Mm } from "../units";
import { isTaken, type Obstacle } from "./crowd";

const SLIDE_STEP_MM = 125;
/// Крутизну ґрунту міряють у радіусі 200 мм, тож рівне під самим схилом починається аж за ним.
const FOOT_REACH_MM = 250;
/// 50 метрів схилу: довших схилів у світах немає, а поштовх рахують на кожен рух пальця.
const MAX_SLIDE_STEPS = 400;
const CHEST_SHARE = 0.6;
const WAYS = Array.from({ length: 16 }, (_, index) => [Math.cos((index * Math.PI) / 8), Math.sin((index * Math.PI) / 8)] as const);

export type Foothold = { at: Vec3Mm; surface: Surface };

/// Де тіло торкається опори, падаючи звідси: найвища поверхня під ним, зокрема й крута.
export function findTouch(space: WorldSpace, [x, y, z]: Vec3Mm, reach: number, surfaces = space.listAllSurfaces(x, z)): Foothold | null {
  const surface = surfaces.reduce<Surface | null>((highest, candidate) => (candidate.y <= y + reach && candidate.y > (highest?.y ?? -Infinity) ? candidate : highest), null);
  return surface && { at: roundVec([x, surface.y, z]), surface };
}

/// Зʼїзд лінією найкрутішого спуску до місця, де вже можна встояти. Стіна, істота чи край світу спиняють вище: на останньому місці, де тіло вміщається, хай і крутому. Коли не вміщається ніде, дорога веде до самого низу.
export function listSlideFootholds(space: WorldSpace, touch: Foothold, body: Body, occupants: readonly Obstacle[] = []): Foothold[] {
  const canFit = ({ at }: Foothold) => space.isBodyClear(at, body) && !isTaken(at, body, occupants);
  const passed = [touch];
  let restIndex = -1;
  for (let here: Foothold | null = touch; here && passed.length <= MAX_SLIDE_STEPS; ) {
    const canRest = canFit(here);
    if (canRest) restIndex = passed.length - 1;
    if (canRest ? !isSteep(here.surface) : restIndex >= 0) break;
    here = findStepDown(space, here, body, canFit);
    if (here) passed.push(here);
  }
  return restIndex < 0 ? passed : passed.slice(0, restIndex + 1);
}

/// Нижче за сам схил не ступаємо: з карниза даху тіло не зривається вдруге. Біля підніжжя, де нижче вже нікуди, виносить на сусіднє рівне, де тіло вміщається.
function findStepDown(space: WorldSpace, here: Foothold, body: Body, canFit: (foothold: Foothold) => boolean): Foothold | null {
  const { at } = here;
  const next = findLowest(listAround(space, here, SLIDE_STEP_MM).filter((around) => around.at[1] < at[1]))
    ?? findLowest(listAround(space, here, FOOT_REACH_MM).filter((around) => around.at[1] <= at[1] && !isSteep(around.surface) && canFit(around)));
  if (!next) return null;
  const findChest = (foot: Vec3Mm): Vec3Mm => [foot[0], foot[1] + body.height * CHEST_SHARE, foot[2]];
  const chest = findChest(at);
  /// Хто впав просто в млинове колесо чи брилу, зсувається з них; крізь стіну поруч дороги немає.
  const isInside = !space.isRayClear([at[0], at[1] + STEP_UP_MM, at[2]], chest, BLOCKS_MOVE);
  return isInside || space.isRayClear(chest, findChest(next.at), BLOCKS_MOVE) ? next : null;
}

const listAround = (space: WorldSpace, { at, surface }: Foothold, reachMm: number): Foothold[] =>
  WAYS.flatMap(([dx, dz]) => {
    const next = findTouch(space, [at[0] + dx * reachMm, at[1], at[2] + dz * reachMm], findSlopeAllowance(reachMm, surface, surface));
    return next && at[1] - next.at[1] <= findSlopeAllowance(reachMm, surface, next.surface) ? [next] : [];
  });

const findLowest = (footholds: readonly Foothold[]) => footholds.reduce<Foothold | null>((lowest, one) => (lowest && lowest.at[1] <= one.at[1] ? lowest : one), null);
