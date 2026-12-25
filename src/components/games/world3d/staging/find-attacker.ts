import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionView } from "@/server/db/game-sessions";

type Attacker = { key: string; ruleset: "RULES_2014" | "RULES_2024" | null };

/// Хто бив: спершу те, що записав світ, далі автор кидка. null — невидимий чи поза полем: показуємо лише наслідок.
export function findAttacker(event: GameRollEventView, view: GameSessionView, isPlaced: (key: string) => boolean): Attacker | null {
  const keys = [event.roll?.worldCue?.from, event.fromCreatureId ? `creature:${event.fromCreatureId}` : null, event.source === "CHARACTER" ? findHeroKey(event, view) : null];
  const key = keys.find((candidate) => !!candidate && isPlaced(candidate));
  if (!key) return null;
  return { key, ruleset: view.creatures.find((creature) => `creature:${creature.id}` === key)?.ruleset ?? null };
}

function findHeroKey({ persName, authorUserId }: GameRollEventView, view: GameSessionView): string | null {
  const heroes = view.members.filter((member) => member.role === "PLAYER" && member.persId !== null);
  const hero = heroes.find((member) => member.persName === persName && member.userId === authorUserId) ?? heroes.find((member) => member.persName === persName) ?? heroes.find((member) => member.userId === authorUserId);
  return hero ? `hero:${hero.heroId}` : null;
}
