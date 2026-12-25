import { findActorBody } from "../actor-body";
import { findFooting, type WorldProblem } from "../inspect";
import { checkPlace, findFall, findFreePlace, type StandingPlace } from "../movement/place";
import type { Occupant } from "../path";
import { STEP_UP_MM, type Body, type WorldSpace } from "../space";
import { roundVec, type Vec3Mm } from "../units";

export type SettlingActor = { id: number | string; name: string; at: Vec3Mm; size: string; mode: string };
/// places — де кожен стоятиме в новій геометрії; blocked — кого треба відсунути; homeless — кому поруч місця немає.
export type ActorPlan<Actor extends SettlingActor = SettlingActor> = { places: Map<Actor["id"], StandingPlace>; blocked: Actor[]; homeless: Actor[] };

/// Одна відповідь для «Публікації» й сервера. Хто летить, тому нова геометрія не заважає, але місце він займає.
export function planActorPlaces<Actor extends SettlingActor>(space: WorldSpace, actors: readonly Actor[]): ActorPlan<Actor> {
  const plan: ActorPlan<Actor> = { places: new Map(), blocked: [], homeless: [] };
  const occupants: Occupant[] = [];
  for (const actor of actors) {
    const body = findActorBody(actor.size);
    const place = actor.mode === "fly" ? null : findOwnPlace(space, actor.at, body);
    if (place) plan.places.set(actor.id, place);
    if (place || actor.mode === "fly") occupants.push({ at: place?.at ?? actor.at, body, isHostile: false });
    else plan.blocked.push(actor);
  }
  for (const actor of plan.blocked) {
    const body = findActorBody(actor.size);
    const place = findFreePlace(space, actor.at, body, occupants) ?? findPlaceAround(space, actor.at, body, occupants);
    if (!place) {
      plan.homeless.push(actor);
      continue;
    }
    plan.places.set(actor.id, place);
    occupants.push({ at: place.at, body, isHostile: false });
  }
  return plan;
}

export const describeHomeless = (actors: readonly SettlingActor[]): WorldProblem[] =>
  actors.map(({ name }) => ({ level: "error", text: `«${name}» опиняється в стіні або без підлоги, а вільного місця за ${REACH_MM / 1000} м довкола немає. Перемістіть фігуру або звільніть місце.` }));

function findOwnPlace(space: WorldSpace, at: Vec3Mm, body: Body): StandingPlace | null {
  const footing = findFooting(space, at);
  const spot = footing && roundVec([at[0], footing.y, at[2]]);
  return spot && space.isBodyClear(spot, body) ? { at: spot, supportId: footing.supportId } : null;
}

const REACH_MM = 4000;
const RING_MM = 250;
/// Замурований не бачить кімнати навколо себе, тож шукаємо без променя: спершу на своїй висоті, далі нижче, і лиш тоді вище.
function findPlaceAround(space: WorldSpace, near: Vec3Mm, body: Body, occupants: readonly Occupant[]): StandingPlace | null {
  const spots = listSpotsAround(near);
  const findFirst = (find: (spot: Vec3Mm) => StandingPlace | null) => {
    for (const spot of spots) {
      const place = find(spot);
      if (place) return place;
    }
    return null;
  };
  const checkAt = (spot: Vec3Mm, reach: number) => {
    const check = checkPlace(space, spot, body, occupants, reach);
    return check.ok ? check.place : null;
  };
  return findFirst((spot) => checkAt(spot, STEP_UP_MM))
    ?? findFirst((spot) => { const below = findFall(space, spot); return below && checkAt(below.at, STEP_UP_MM); })
    ?? findFirst((spot) => checkAt(spot, REACH_MM));
}

function listSpotsAround([x, y, z]: Vec3Mm): Vec3Mm[] {
  const spots: Vec3Mm[] = [[x, y, z]];
  for (let ring = RING_MM; ring <= REACH_MM; ring += RING_MM) {
    const count = Math.ceil((Math.PI * ring) / RING_MM);
    for (let index = 0; index < count; index += 1) {
      const turn = (index / count) * 2 * Math.PI;
      spots.push([x + Math.sin(turn) * ring, y, z + Math.cos(turn) * ring]);
    }
  }
  return spots;
}
