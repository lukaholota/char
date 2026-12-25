import type { WorldActorView } from "@/rules/world3d/protocol";
import { canAct } from "@/rules/world3d/turn";
import type { GameSessionView } from "@/server/db/game-sessions";

export type LootHero = { memberId: number; name: string; canCommand: boolean; isHere: boolean };

export function listLootHeroes({ members, isArchived, myRole }: Pick<GameSessionView, "members" | "isArchived" | "myRole">, actors: readonly Pick<WorldActorView, "key" | "canMove">[]): LootHero[] {
  return members.flatMap(({ heroId, persId, persName, lifeState, conditions }) => {
    if (persId === null) return [];
    const actor = actors.find(({ key }) => key === `hero:${heroId}`);
    const isAble = myRole === "GM" || (lifeState.kind === "up" && canAct(conditions.conditions));
    return [{ memberId: heroId, name: persName ?? "Герой", isHere: actor !== undefined, canCommand: !isArchived && isAble && Boolean(actor?.canMove) }];
  });
}
