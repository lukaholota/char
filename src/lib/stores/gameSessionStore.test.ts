import { describe, expect, it } from "vitest";
import { moveRollSwitchesIntoChoices } from "@/lib/stores/gameSessionStore";

describe("moveRollSwitchesIntoChoices", () => {
  it("keeps a player's changed switches as their own choice and drops the old fields", () => {
    const state = moveRollSwitchesIntoChoices({ isRollInstant: false, isTrayClosedAfterRoll: true, rollChoices: { isDamageAutoRolled: false }, portraitScale: 120 });
    expect(state.rollChoices).toEqual({ isDamageAutoRolled: false, isRollInstant: false, isTrayClosedAfterRoll: true });
    expect(state.portraitScale).toBe(120);
    expect(state).not.toHaveProperty("isRollInstant");
  });

  it("leaves untouched defaults to the campaign", () => {
    expect(moveRollSwitchesIntoChoices({ isRollInstant: true, isTrayClosedAfterRoll: false }).rollChoices).toEqual({});
    expect(moveRollSwitchesIntoChoices(undefined).rollChoices).toEqual({});
  });
});
