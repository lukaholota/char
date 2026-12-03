import { describe, expect, it } from "vitest";
import { isLiveTokenKey, listTokenPositions, MAX_LIVE_DRAG_TOKENS, parseLiveTokenDrags } from "@/rules/live-token-drag";

const view = {
  members: [{ heroId: 1, token: { x: 0.1, y: 0.2 } }, { heroId: 2, token: null }],
  creatures: [{ id: 7, token: { x: 0.5, y: 0.5 } }, { id: 8, token: null }],
};

describe("live token drag", () => {
  it("reads frames of heroes and creatures", () => {
    const frame = [{ key: "hero-1", x: 0.3, y: 0.4 }, { key: "creature-7", x: 0, y: 1 }];
    expect(parseLiveTokenDrags(JSON.parse(JSON.stringify(frame)))).toEqual(frame);
  });

  it("rejects a whole frame with any bad token", () => {
    expect(parseLiveTokenDrags([{ key: "object-3", x: 0.1, y: 0.1 }])).toBeNull();
    expect(parseLiveTokenDrags([{ key: "hero-1", x: 0.1 }])).toBeNull();
    expect(parseLiveTokenDrags([{ x: 0.1, y: 0.1 }])).toBeNull();
    expect(parseLiveTokenDrags([null])).toBeNull();
    expect(parseLiveTokenDrags([])).toBeNull();
    expect(parseLiveTokenDrags({ key: "hero-1", x: 0.1, y: 0.1 })).toBeNull();
    expect(parseLiveTokenDrags(Array.from({ length: MAX_LIVE_DRAG_TOKENS + 1 }, (_, id) => ({ key: `hero-${id}`, x: 0.1, y: 0.1 })))).toBeNull();
  });

  it("knows which keys can move live", () => {
    expect(isLiveTokenKey("hero-12")).toBe(true);
    expect(isLiveTokenKey("creature-3")).toBe(true);
    expect(isLiveTokenKey("object-3")).toBe(false);
  });

  it("lists positions only of tokens the viewer sees on the map", () => {
    expect(listTokenPositions(view)).toEqual(new Map([["hero-1", { x: 0.1, y: 0.2 }], ["creature-7", { x: 0.5, y: 0.5 }]]));
  });
});
