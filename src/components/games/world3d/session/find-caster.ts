import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import { useSheetPersStore } from "@/lib/stores/sheetPersStore";
import type { GameSessionView } from "@/server/db/game-sessions";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";

/// Чаклує той, з чийого листа чи статблоку натиснули, хоч би кого вибрали у світі. null — його у світі немає.
export function findCaster(roll: DiceRollContext, crew: Pick<ActorCrew, "find" | "list">, findChosen: () => CrewActor | null): CrewActor | null {
  const creatureId = roll.fromCreatureId ?? roll.rollerCreatureId;
  if (creatureId) return crew.find(`creature:${creatureId}`) ?? findChosen();
  const sheetPersId = findSheetPersId(roll);
  return sheetPersId === null ? findChosen() : crew.list().find(({ person }) => person.persId === sheetPersId) ?? null;
}

type OwnView = Pick<GameSessionView, "members" | "myUserId" | "myRole">;

/// Свій герой у світі — той, чий лист відкрито. У майстра без листа його немає: рухи й вільні кидки він робить за вибраного.
export function findOwnHeroKey({ members, myUserId, myRole }: OwnView, isPlaced: (key: string) => boolean): string | null {
  const own = members.filter(({ userId, persId, heroId }) => userId === myUserId && persId !== null && isPlaced(`hero:${heroId}`));
  const sheetPersId = useSheetPersStore.getState().pers?.persId;
  const hero = own.find(({ persId }) => persId === sheetPersId) ?? (myRole === "GM" ? undefined : own[0]);
  return hero ? `hero:${hero.heroId}` : null;
}

export const findSheetPersId = (roll: DiceRollContext): number | null => (roll.isCreatureRoll ? null : (useSheetPersStore.getState().pers?.persId ?? null));
