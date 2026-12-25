import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import { useSheetPersStore } from "@/lib/stores/sheetPersStore";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";

/// Чаклує той, з чийого листа чи статблоку натиснули, хоч би кого вибрали у світі. null — його у світі немає.
export function findCaster(roll: DiceRollContext, crew: Pick<ActorCrew, "find" | "list">, findChosen: () => CrewActor | null): CrewActor | null {
  const creatureId = roll.fromCreatureId ?? roll.rollerCreatureId;
  if (creatureId) return crew.find(`creature:${creatureId}`) ?? findChosen();
  const sheetPersId = findSheetPersId(roll);
  return sheetPersId === null ? findChosen() : crew.list().find(({ person }) => person.persId === sheetPersId) ?? null;
}

export const findSheetPersId = (roll: DiceRollContext): number | null => (roll.isCreatureRoll ? null : (useSheetPersStore.getState().pers?.persId ?? null));
