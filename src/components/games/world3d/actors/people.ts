import type { RollTargetRef } from "@/rules/map-target-picks";
import type { TokenConditions } from "@/rules/token-conditions";
import type { GameSessionView, LastingAura } from "@/server/db/game-sessions";

export type PersonTone = "own" | "ally" | "foe" | "neutral";
/// Подоба звіра: герой лишається собою, а його фігура у світі виглядає так.
export type PersonForm = { name: string; imageUrl: string | null };
/// Те, що кімната вже знає про учасника: імʼя, портрет, стан. Місце у світі приходить окремо зі знімком світу.
export type WorldPerson = {
  key: string; name: string; imageUrl: string | null; form: PersonForm | null; tone: PersonTone; isMine: boolean; target: RollTargetRef | null; persId: number | null; creatureId: number | null;
  isDown: boolean; isTurn: boolean; isFighting: boolean; health: { share: number; label: string } | null;
  lasting: LastingAura | null;
} & TokenConditions;

export function listWorldPeople(view: GameSessionView): Map<string, WorldPerson> {
  const turnId = view.combat?.currentId ?? null;
  const current = view.combat?.combatants.find((combatant) => combatant.id === turnId) ?? null;
  const fighters = view.combat?.combatants ?? [];
  const myHeroIds = new Set(view.members.filter(({ userId }) => userId === view.myUserId).map(({ heroId }) => heroId));
  const heroes = view.members.filter((member) => member.role === "PLAYER" || member.persId !== null).map((member): WorldPerson => ({
    key: `hero:${member.heroId}`,
    name: member.persName ?? member.name,
    imageUrl: member.avatarUrl,
    form: member.beastForm && { name: member.beastForm.name, imageUrl: member.beastForm.imageUrl },
    tone: member.userId === view.myUserId ? "own" : "ally",
    isMine: member.userId === view.myUserId,
    target: member.persId === null ? null : { persId: member.persId },
    persId: member.persId,
    creatureId: null,
    isDown: member.lifeState.kind !== "up",
    isTurn: current?.hero?.persId !== undefined && current.hero.persId === member.persId,
    isFighting: member.persId !== null && fighters.some(({ hero }) => hero?.persId === member.persId),
    health: member.heroState ? describeHealth(member.heroState.combat.currentHp, member.heroState.combat.maxHp) : null,
    lasting: member.lifeState.kind === "up" ? member.lasting : null,
    ...member.conditions,
  }));
  const creatures = view.creatures.map((creature): WorldPerson => ({
    key: `creature:${creature.id}`,
    name: creature.label,
    imageUrl: creature.imageUrl,
    form: null,
    tone: creature.borderColor === "red" ? "foe" : creature.borderColor === "green" || creature.controllerHeroId !== null ? "ally" : "neutral",
    isMine: creature.controllerHeroId !== null && myHeroIds.has(creature.controllerHeroId),
    target: { creatureId: creature.id },
    persId: null,
    creatureId: creature.id,
    isDown: creature.isDown,
    isTurn: current?.creature?.id === creature.id,
    isFighting: fighters.some((fighter) => fighter.creature?.id === creature.id),
    health: creature.hitPoints ? describeHealth(creature.hitPoints.current, creature.hitPoints.max) : null,
    lasting: null,
    ...creature.conditions,
  }));
  return new Map([...heroes, ...creatures].map((person) => [person.key, person]));
}

const describeHealth = (current: number, max: number) => ({ share: max > 0 ? Math.min(1, Math.max(0, current / max)) : 0, label: `${current} / ${max}` });

export function findInitials(name: string): string {
  const words: string[] = name.match(/[\p{L}\p{N}][^\s()]*/gu) ?? [];
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toLocaleUpperCase("uk");
}
