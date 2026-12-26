import type { MapCreatureView } from "@/rules/game-map-creatures";
import type { GameRollEventView } from "@/server/db/game-roll-events";

type RoomCreature = Pick<MapCreatureView, "id" | "label" | "imageUrl">;
export type RollAuthor = { name: string; avatarUrl: string | null };

/// persName кидка зі статблока — це герой гравця, а не істота. Без fromCreatureId її не видно, тож не кажемо, хто бив.
export function findAttacker({ source, fromCreatureId, persName, authorName, avatarUrl }: GameRollEventView, creatures: RoomCreature[] = []): RollAuthor | null {
  if (fromCreatureId === undefined) return source === "CHARACTER" ? { name: persName ?? authorName, avatarUrl } : null;
  const creature = creatures.find(({ id }) => id === fromCreatureId);
  return creature ? { name: creature.label, avatarUrl: creature.imageUrl } : null;
}

/// Рядок журналу без підпису не буває: істоту, якої в сцені вже нема, підписує той, хто за неї кидав.
export function findRollAuthor(event: GameRollEventView, creatures?: RoomCreature[]): RollAuthor {
  const name = event.fromCreatureId === undefined ? event.persName ?? event.authorName : event.authorName;
  return findAttacker(event, creatures) ?? { name, avatarUrl: event.avatarUrl };
}
