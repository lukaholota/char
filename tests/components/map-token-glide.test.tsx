// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { useLiveTokenDrags } from "@/lib/components/game/live-token-drags";
import { MapTokenSlot, type TokenGroupBinding } from "@/components/games/MapTokenSlot";
import { collectDraggedTokens } from "@/components/games/use-share-token-drag";

afterEach(() => {
  cleanup();
  useLiveTokenDrags.setState({}, true);
});

function renderSlot(props: { motion?: { liveKey: string; isMovedLocally: boolean }; isGroupFollower?: boolean }) {
  return (render(<MapTokenSlot position={{ x: 0.5, y: 0.5 }} size="40px" {...props}>токен</MapTokenSlot>).container.firstElementChild as HTMLElement).style;
}

function bindGroup(members: Array<{ key: string; position: { x: number; y: number } }>): TokenGroupBinding {
  return { isGrouped: (key) => members.some((member) => member.key === key), moveWith: () => false, findMembers: () => members, withGrab: (_key, binding) => binding };
}

describe("map token glide", () => {
  const motion = { liveKey: "hero-1", isMovedLocally: false };

  it("glides a server move with ease-out and live drag frames linearly from the live position", () => {
    const move = renderSlot({ motion });
    expect(move.transitionDuration).toBe("400ms");
    expect(move.transitionTimingFunction).toBe("ease-out");
    cleanup();
    act(() => useLiveTokenDrags.setState({ "hero-1": { x: 0.25, y: 0.75 } }));
    const live = renderSlot({ motion });
    expect(live.transitionDuration).toBe("120ms");
    expect(live.transitionTimingFunction).toBe("linear");
    expect([live.left, live.top]).toEqual(["25%", "75%"]);
  });

  it("jumps for a local move and ignores live frames then", () => {
    act(() => useLiveTokenDrags.setState({ "hero-1": { x: 0.25, y: 0.75 } }));
    const local = renderSlot({ motion: { ...motion, isMovedLocally: true } });
    expect(local.transitionProperty).toBe("");
    expect(local.left).toBe("50%");
  });

  it("does not glide without motion or while following a dragged group", () => {
    expect(renderSlot({}).transitionProperty).toBe("");
    expect(renderSlot({ motion, isGroupFollower: true }).transitionProperty).toBe("");
  });
});

describe("collectDraggedTokens", () => {
  const from = { x: 0.2, y: 0.2 };
  const to = { x: 0.3, y: 0.25 };

  it("sends only the dragged token when it is not grouped", () => {
    expect(collectDraggedTokens({ key: "hero-1", from, to }, bindGroup([]))).toEqual([{ key: "hero-1", ...to }]);
  });

  it("moves group followers by the same step and skips map objects", () => {
    const group = bindGroup([{ key: "hero-1", position: from }, { key: "creature-7", position: { x: 0.5, y: 0.5 } }, { key: "object-3", position: { x: 0.1, y: 0.1 } }]);
    const drags = collectDraggedTokens({ key: "hero-1", from, to }, group);
    expect(drags.map((drag) => drag.key)).toEqual(["hero-1", "creature-7"]);
    expect(drags[1].x).toBeCloseTo(0.6);
    expect(drags[1].y).toBeCloseTo(0.55);
  });

  it("sends nothing while the token is off the map", () => {
    expect(collectDraggedTokens({ key: "hero-1", from: null, to }, bindGroup([]))).toEqual([]);
    expect(collectDraggedTokens({ key: "hero-1", from, to: null }, bindGroup([]))).toEqual([]);
  });
});
