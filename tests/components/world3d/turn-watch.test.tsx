import { expect, it, vi } from "vitest";
import { openTurnWatch } from "@/components/games/world3d/staging/turn-watch";
import type { GameSessionView } from "@/server/db/game-sessions";

const buildView = (combat: { round: number; currentId: number } | null, conditions: string[] = [], darkvisionFeet = 0) =>
  ({ combat, members: [{ heroId: 7, conditions: { conditions, exhaustionLevel: 0 }, beastForm: null, darkvisionFeet }], creatures: [] }) as unknown as GameSessionView;

it("новий хід, раунд, стан і темний зір перечитують світ, а решта змін кімнати — ні", () => {
  const refresh = vi.fn(async () => undefined);
  const first = buildView({ round: 1, currentId: 1 });
  const watch = openTurnWatch({ sync: { refresh } as never, readView: () => first });
  watch.showPeople!(buildView({ round: 1, currentId: 1 }));
  expect(refresh).not.toHaveBeenCalled();
  watch.showPeople!(buildView({ round: 1, currentId: 2 }));
  watch.showPeople!(buildView({ round: 2, currentId: 2 }));
  watch.showPeople!(buildView({ round: 2, currentId: 2 }, ["prone"]));
  watch.showPeople!(buildView(null, ["prone"]));
  watch.showPeople!(buildView(null, ["prone"], 60));
  expect(refresh).toHaveBeenCalledTimes(5);
});
