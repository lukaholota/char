import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import { findGapMm } from "@/rules/world3d/combat/aim-line";
import type { MapCreatureView } from "@/rules/game-map-creatures";
import type { WorldActorView } from "@/rules/world3d/protocol";
import type { CrewActor } from "../actors/actor-crew";

type Fighter = { key: string; view: Pick<CrewActor["view"], "at" | "size" | "isFoe">; person: Pick<CrewActor["person"], "target" | "isDown" | "conditions"> };
const HELPLESS = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"];

export const isAlert = ({ person }: Pick<Fighter, "person">) => !person.isDown && !person.conditions.some((condition) => HELPLESS.includes(condition));
export const isOpponent = (left: Fighter, right: Fighter) => left.view.isFoe !== right.view.isFoe;
export const toSide = ({ view }: Pick<Fighter, "view">) => ({ at: view.at, size: view.size });

/// Істота зі статблоку знає себе сама; кидок із листа робить власний герой.
export function findRollerKey(roll: Pick<DiceRollContext, "fromCreatureId" | "rollerCreatureId"> | null, ownKey: string | null): string | null {
  const creatureId = roll?.fromCreatureId ?? roll?.rollerCreatureId;
  return creatureId ? `creature:${creatureId}` : ownKey;
}

/// Удар зброєю редакції не несе: у героя вона в знімку світу, в істоти — у статблоці.
export const findFighterRuleset = ({ key, creatureId }: Pick<CrewActor["person"], "key" | "creatureId">, actors: readonly Pick<WorldActorView, "key" | "ability">[], creatures: readonly Pick<MapCreatureView, "id" | "ruleset">[]) =>
  actors.find((actor) => actor.key === key)?.ability?.ruleset ?? creatures.find(({ id }) => id === creatureId)?.ruleset;

/// Черга для клавіатури: спершу супротивники від найближчого, далі свої, полеглі наприкінці.
export function listTargetKeys(actors: readonly Fighter[], roller: Fighter | null, isHeal: boolean): string[] {
  const rank = (actor: Fighter) => (actor.person.isDown ? 2 : 0) + (!isHeal && roller && !isOpponent(roller, actor) ? 1 : 0);
  const gap = (actor: Fighter) => (roller ? findGapMm(toSide(roller), toSide(actor)) : 0);
  return actors
    .filter(({ key, person }) => person.target && (isHeal ? "persId" in person.target : key !== roller?.key))
    .toSorted((left, right) => rank(left) - rank(right) || gap(left) - gap(right) || left.key.localeCompare(right.key))
    .map(({ key }) => key);
}
