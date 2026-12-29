import { describe, expect, it } from "vitest";
import { findAttacker } from "@/components/games/world3d/staging/find-attacker";
import { EMPTY_GAME_ROLL } from "@/rules/game-roll";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionView } from "@/server/db/game-sessions";

const view = {
  creatures: [{ id: 2, ruleset: "RULES_2014", isDown: false, statblockName: "Вовк", customName: "Вовк", label: "Вовк", playerLabel: "Вовк" }],
  members: [{ role: "PLAYER", persId: 11, persName: "Каель", userId: 3, heroId: 1 }],
  combat: null,
} as unknown as GameSessionView;
const buildEvent = (overrides: object) => ({ source: "FREE", label: "Вовкулака · Укус", persName: null, authorUserId: 1, roll: EMPTY_GAME_ROLL, ...overrides }) as unknown as GameRollEventView;
const findShown = (overrides: object, placed = ["creature:2", "hero:1"]) => findAttacker(buildEvent(overrides), view, (key) => placed.includes(key))?.key ?? null;

describe("хто замахується", () => {
  it("істоту визначає її id, а не схожа назва: невидимий Вовкулака не змушує бити Вовка", () => {
    expect(findShown({})).toBeNull();
    expect(findShown({ label: "Вовк · Укус" })).toBeNull();
    expect(findShown({ fromCreatureId: 7 })).toBeNull();
    expect(findShown({ fromCreatureId: 2 })).toBe("creature:2");
    expect(findShown({ roll: { ...EMPTY_GAME_ROLL, worldCue: { sceneId: 1, from: "creature:2", spell: null, volume: null } } })).toBe("creature:2");
  });

  it("кидок з листа — це герой автора", () => {
    expect(findShown({ source: "CHARACTER", persName: "Каель", authorUserId: 3, label: "Меч" })).toBe("hero:1");
  });

  it("кидок з листа героя, якого веде майстер, — теж його", () => {
    const master = { role: "GM", userId: 1 };
    const table = { ...view, members: [{ ...master, persId: null, persName: null, heroId: 8 }, { ...master, persId: 12, persName: "Мірель", heroId: 9 }, ...view.members] } as unknown as GameSessionView;
    expect(findAttacker(buildEvent({ source: "CHARACTER", persName: "Мірель", authorUserId: 1, label: "Меч" }), table, () => true)?.key).toBe("hero:9");
  });
});
