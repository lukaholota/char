import type { GameSessionView } from "@/server/db/game-sessions";
import type { WorldContext, WorldExtension } from "../session/world-extension";

/// Чий хід і скільки руху лишилось, рахує знімок світу, а про новий хід, стан чи подобу каже кімната.
export function openTurnWatch({ sync, readView }: Pick<WorldContext, "sync" | "readView">): WorldExtension {
  let known = findMoveFacts(readView());
  return {
    showPeople(view) {
      const facts = findMoveFacts(view);
      if (facts === known) return;
      known = facts;
      void sync.refresh();
    },
    dispose() {},
  };
}

const findMoveFacts = ({ combat, members, creatures }: GameSessionView) => JSON.stringify([
  combat?.round, combat?.currentId,
  members.map(({ heroId, conditions, beastForm, darkvisionFeet }) => [heroId, conditions, beastForm?.name, darkvisionFeet]),
  creatures.map(({ id, conditions }) => [id, conditions]),
]);
